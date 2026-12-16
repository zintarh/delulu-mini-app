"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePublicClient } from "wagmi";
import { encodeFunctionData, zeroAddress, type Address, type Hash } from "viem";
import { useAuth } from "@/hooks/use-auth";
import { useUnifiedSignMessage } from "@/hooks/use-unified-sign-message";
import { useUnifiedWriteContract } from "@/hooks/use-unified-write-contract";
import { useNoGas } from "@/contexts/no-gas-context";
import {
  FLOW_ABI,
  FLOW_CHAIN,
  FLOW_COUNCIL,
  IDENTITY_ABI,
  IDENTITY_CONTRACT,
  PROJECT_RECIPIENT,
  ballotIsCastable,
  buildFlowVote,
  flowAllocation,
  hasUnallocatedVotes,
  flowClaimMessage,
  matchesFlowVoteTransaction,
  type FlowSnapshot,
} from "@/lib/flow-state";

type ErrLike = { code?: unknown; name?: unknown; message?: unknown; shortMessage?: unknown; cause?: unknown };
const isUserRejected = (err: unknown): boolean => {
  if (!err || typeof err !== "object") return false;
  const e = err as ErrLike;
  if (e.code === 4001 || e.name === "UserRejectedRequestError") return true;
  if (typeof e.message === "string" && /user rejected|rejected the request|user denied|user cancel|request rejected/i.test(e.message)) return true;
  return isUserRejected(e.cause);
};
const isNoGas = (err: unknown): boolean => {
  if (!err || typeof err !== "object") return false;
  const e = err as ErrLike;
  const text = [e.message, e.shortMessage, e.name].filter((v) => typeof v === "string").join(" ");
  return /insufficient funds|insufficient balance|exceeds balance|gas required exceeds|InsufficientFunds/i.test(text) || isNoGas(e.cause);
};

/** at: when it was sent. A hash with no receipt after STALE_MS never landed. */
type Pending = { hash: Hash; amount: string; at?: number };
const STALE_MS = 5 * 60_000;
const pendingKey = (address: Address) => `flow-vote:${FLOW_CHAIN}:${FLOW_COUNCIL}:${address.toLowerCase()}`;
const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

/** Where the player stands: what the one button does next. */
export type FlowVoteStatus = "loading" | "verify" | "vote" | "voted" | "full" | "closed";

/**
 * Vote for Delulu on Flow State from inside the app, in one tap:
 * claim votes if needed (a signed message, no fee) → give Delulu every vote
 * not already on another project → wait for the receipt and check that the
 * transaction really cast it. A pending hash is kept, so a reload never sends
 * a second vote. Adapted from Calebux/flowstate-vote-kit's useFlowVote, routed
 * through our own wallet hooks (Web3Auth / Privy / wagmi).
 */
export function useFlowVote() {
  const { address: authAddress } = useAuth();
  const address = (authAddress?.toLowerCase() ?? null) as Address | null;
  const client = usePublicClient({ chainId: FLOW_CHAIN });
  const sign = useUnifiedSignMessage();
  const { writeContractAsync } = useUnifiedWriteContract();
  const { trigger: triggerNoGas } = useNoGas();

  const [snapshot, setSnapshot] = useState<FlowSnapshot | null>(null);
  /** null while the cast is still being checked on chain. */
  const [canCast, setCanCast] = useState<boolean | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const running = useRef(false);
  /** Out of gas mid-vote: the fee we need (wei). The vote sends itself once the wallet can pay it. */
  const [waitingGas, setWaitingGas] = useState<bigint | null>(null);
  const owner = useRef(address);
  owner.current = address;
  // Every step re-checks the signed-in wallet, so nothing carries across an account switch.
  const assertOwner = useCallback(
    (a: Address) => {
      if (owner.current !== a) throw new Error("Your wallet changed. Open this again with the account you want to use.");
    },
    [],
  );

  const readSnapshot = useCallback(
    async (a: Address): Promise<FlowSnapshot> => {
      if (!client) throw new Error("Can't reach Celo right now. Try again.");
      const [voter, votes, maxSpread, root, recipient] = await Promise.all([
        client.readContract({ address: FLOW_COUNCIL, abi: FLOW_ABI, functionName: "getVoter", args: [a] }),
        client.readContract({ address: FLOW_COUNCIL, abi: FLOW_ABI, functionName: "getVotes", args: [a] }),
        client.readContract({ address: FLOW_COUNCIL, abi: FLOW_ABI, functionName: "maxVotingSpread" }),
        client.readContract({ address: IDENTITY_CONTRACT, abi: IDENTITY_ABI, functionName: "getWhitelistedRoot", args: [a] }),
        client.readContract({ address: FLOW_COUNCIL, abi: FLOW_ABI, functionName: "getRecipient", args: [PROJECT_RECIPIENT] }),
      ]);
      return {
        votingPower: voter.votingPower,
        votes,
        maxSpread,
        verified: root !== zeroAddress,
        recipientActive: recipient.account.toLowerCase() === PROJECT_RECIPIENT,
        registered: voter.account.toLowerCase() === a.toLowerCase(),
      };
    },
    [client],
  );

  // Load: the snapshot, plus any vote sent before a reload.
  useEffect(() => {
    setSnapshot(null);
    setCanCast(null);
    setPending(null);
    setWaitingGas(null);
    setError("");
    setNotice("");
    if (!address) return;
    try {
      const saved = JSON.parse(localStorage.getItem(pendingKey(address)) ?? "null");
      if (saved && /^0x[0-9a-f]{64}$/i.test(saved.hash) && /^\d{1,29}$/.test(saved.amount)) setPending(saved);
      else if (saved) localStorage.removeItem(pendingKey(address));
    } catch {
      /* storage blocked — the in-memory state still guards this visit */
    }
    let cancelled = false;
    readSnapshot(address)
      .then((s) => !cancelled && owner.current === address && setSnapshot(s))
      .catch(() => !cancelled && setError("Couldn't load your votes. Try again."));
    const refresh = () => {
      if (document.visibilityState !== "visible" || !address) return;
      readSnapshot(address)
        .then((s) => !cancelled && owner.current === address && setSnapshot(s))
        .catch(() => undefined);
    };
    document.addEventListener("visibilitychange", refresh);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [address, readSnapshot]);

  // The ask only opens once this wallet's ballot would be accepted. A raised
  // budget in our maths is not enough: vote() still reverts until the council
  // has the new votes live.
  useEffect(() => {
    if (!snapshot || !address || !client) return;
    if (!ballotIsCastable(snapshot)) {
      setCanCast(false);
      return;
    }
    const votes = buildFlowVote(snapshot, flowAllocation(snapshot).maximum);
    let cancelled = false;
    setCanCast(null);
    client
      .simulateContract({ account: address, address: FLOW_COUNCIL, abi: FLOW_ABI, functionName: "vote", args: [votes] })
      .then(() => {
        if (!cancelled) setCanCast(true);
      })
      .catch(() => {
        if (!cancelled) setCanCast(false);
      });
    return () => {
      cancelled = true;
    };
  }, [snapshot, address, client]);

  const finishReceipt = useCallback(
    async (a: Address, record: Pending, wait: boolean): Promise<boolean> => {
      if (!client) throw new Error("Can't reach Celo right now.");
      const clear = () => {
        try {
          localStorage.removeItem(pendingKey(a));
        } catch {
          /* optional */
        }
        setPending(null);
      };
      let receipt;
      try {
        receipt = wait ? await client.waitForTransactionReceipt({ hash: record.hash, confirmations: 1, timeout: 45_000 }) : await client.getTransactionReceipt({ hash: record.hash });
      } catch {
        // Celo makes a block every second. A vote with no receipt after a few
        // minutes was never mined (or is from an old round with no time
        // saved). Drop it so the next tap votes, instead of a tap that only
        // ever says "still confirming". Sending it again is safe: vote()
        // sets Delulu's amount, it doesn't add to it.
        if (!wait && (!record.at || Date.now() - record.at > STALE_MS)) {
          clear();
          return true;
        }
        setNotice("Your vote is sent and still confirming — don't vote again.");
        return false;
      }
      if (receipt.status === "success") {
        const tx = await client.getTransaction({ hash: receipt.transactionHash }).catch(() => null);
        if (!tx) {
          setNotice("Your vote is in — still checking it. Tap to check again.");
          return false;
        }
        if (!matchesFlowVoteTransaction(a, record.amount, tx)) {
          try {
            localStorage.removeItem(pendingKey(a));
          } catch {
            /* optional */
          }
          setPending(null);
          throw new Error("That transaction wasn't your vote. Tap Vote to try again.");
        }
      }
      try {
        localStorage.removeItem(pendingKey(a));
      } catch {
        /* optional */
      }
      setPending(null);
      if (receipt.status !== "success") throw new Error("The vote didn't go through. Tap Vote to try again.");
      assertOwner(a);
      setNotice("");
      setSnapshot(await readSnapshot(a).catch(() => null));
      return true;
    },
    [client, assertOwner, readSnapshot],
  );

  const run = useCallback(
    async (label: string, action: (a: Address) => Promise<void>) => {
      if (running.current || !address) return;
      running.current = true;
      setBusy(label);
      setError("");
      setNotice("");
      try {
        await action(address);
      } catch (err) {
        if (isUserRejected(err)) setNotice("Cancelled — no vote was sent.");
        else if (isNoGas(err)) {
          setNotice("Getting you a little CELO for the fee. Your vote will send by itself.");
          setWaitingGas((w) => w ?? 10n ** 16n); // 0.01 CELO when the wallet couldn't tell us the fee
          triggerNoGas({ force: true });
        } else setError(err instanceof Error && err.message.length < 200 ? err.message : "Something went wrong. Try again.");
      } finally {
        running.current = false;
        setBusy("");
      }
    },
    [address, triggerNoGas],
  );

  /** The one button: claim votes if needed, then give Delulu all the votes that aren't on another project. */
  const voteAll = useCallback(
    () =>
      run("Getting your votes…", async (a) => {
        if (!client) throw new Error("Can't reach Celo right now.");
        // A vote from before (often last round's) is checked first. Once it's
        // settled the same tap carries on, so a returning voter never taps
        // and sees nothing happen.
        if (pending) {
          setBusy("Checking your vote…");
          if (!(await finishReceipt(a, pending, false))) return;
          setBusy("Getting your votes…");
        }
        let state = await readSnapshot(a);
        assertOwner(a);
        setSnapshot(state);
        if (flowAllocation(state).voted && !hasUnallocatedVotes(state)) return;
        if (!state.verified) throw new Error("Verify your face first — it's what gives you votes.");

        // 1. Claim: one signed message (no fee). Flow State's bot adds the wallet as a voter.
        if (state.votingPower === 0n) {
          const issuedAt = Date.now();
          const signature = await sign(flowClaimMessage(a, issuedAt));
          assertOwner(a);
          const res = await fetch("/api/flowstate", {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-flow-vote": "1" },
            body: JSON.stringify({ address: a, issuedAt, signature }),
            signal: AbortSignal.timeout(30_000),
          });
          const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
          if (!res.ok || !data?.ok) throw new Error(data?.error ?? "Flow State didn't answer. Try again in a moment.");
          // The voter lands on-chain within a few seconds.
          for (let i = 0; i < 6 && state.votingPower === 0n; i++) {
            await sleep(2500);
            state = await readSnapshot(a);
          }
          assertOwner(a);
          setSnapshot(state);
          if (state.votingPower === 0n) {
            setNotice("Your votes are on the way — tap Vote again in a minute.");
            return;
          }
        }

        // 2. Vote: everything not already on another project goes to Delulu.
        setBusy("Voting…");
        const { maximum } = flowAllocation(state);
        const votes = buildFlowVote(state, maximum);
        await client.simulateContract({ account: a, address: FLOW_COUNCIL, abi: FLOW_ABI, functionName: "vote", args: [votes] });
        const data = encodeFunctionData({ abi: FLOW_ABI, functionName: "vote", args: [votes] });
        const [gas, gasPrice, balance] = await Promise.all([client.estimateGas({ account: a, to: FLOW_COUNCIL, data }), client.getGasPrice(), client.getBalance({ address: a })]);
        const fee = (gas * gasPrice * 12n) / 10n;
        if (balance < fee) {
          setWaitingGas(fee);
          triggerNoGas({ force: true });
          setNotice("Getting you a little CELO for the fee. Your vote will send by itself.");
          return;
        }
        setWaitingGas(null);
        assertOwner(a);
        const hash = await writeContractAsync({ address: FLOW_COUNCIL, abi: FLOW_ABI, functionName: "vote", args: [votes] });
        const record: Pending = { hash, amount: votes[0].amount.toString(), at: Date.now() };
        try {
          localStorage.setItem(pendingKey(a), JSON.stringify(record));
        } catch {
          /* the visible pending state still guards a resend */
        }
        setPending(record);
        setBusy("Confirming…");
        await finishReceipt(a, record, true);
      }),
    [run, client, pending, finishReceipt, readSnapshot, assertOwner, sign, writeContractAsync, triggerNoGas],
  );

  // Out of gas: watch the balance (the silent top-up or the gas popup fills it)
  // and send the vote as soon as the fee fits. Gives up after 3 minutes; the
  // button still works after that.
  const resume = useRef(voteAll);
  resume.current = voteAll;
  useEffect(() => {
    if (waitingGas == null || !address || !client) return;
    let stopped = false;
    const startedAt = Date.now();
    const tick = async () => {
      if (stopped) return;
      if (Date.now() - startedAt > 3 * 60_000) {
        setWaitingGas(null);
        setNotice("Still no CELO for the fee. Tap Vote once your wallet has some.");
        return;
      }
      const balance = await client.getBalance({ address }).catch(() => 0n);
      if (stopped) return;
      if (balance >= waitingGas && !running.current) {
        setWaitingGas(null);
        void resume.current();
        return;
      }
      window.setTimeout(tick, 3000);
    };
    const t = window.setTimeout(tick, 3000);
    return () => {
      stopped = true;
      window.clearTimeout(t);
    };
  }, [waitingGas, address, client]);

  const allocation = snapshot ? flowAllocation(snapshot) : null;
  // A raised budget (the next epoch's 20 or 30) leaves the old amount on
  // Delulu. That unused budget opens the popup again. A full ballot does not.
  const status: FlowVoteStatus = !snapshot
    ? "loading"
    : !snapshot.recipientActive
      ? "closed"
      : allocation!.voted && !hasUnallocatedVotes(snapshot)
        ? "voted"
        : !snapshot.verified
          ? "verify"
          : snapshot.votingPower > 0n && allocation!.maximum === 0n
            ? "full"
            : "vote";

  return {
    status,
    /** They already backed Delulu, and editVoter has since raised their budget. */
    again: !!allocation && allocation.voted && !!snapshot && hasUnallocatedVotes(snapshot),
    /** Delulu's votes from this player, and how many they have in all (0 before claiming). */
    votes: allocation ? allocation.current + allocation.past : 0n,
    votingPower: snapshot?.votingPower ?? 0n,
    /** Votes this tap gives Delulu: everything free minus what's already on it (10 in a new round). */
    newVotes: allocation ? Number(allocation.maximum > allocation.current ? allocation.maximum - allocation.current : 0n) : 0,
    /** True only after the council accepts this wallet's vote. null while that check is in flight. */
    canCast,
    pending,
    /** Waiting for gas; the vote sends itself when it lands. */
    waitingGas: waitingGas != null,
    busy,
    error,
    notice,
    voteAll,
  };
}
