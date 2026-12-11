"use client";

import { useAccount, useWriteContract } from "wagmi";
import { type Abi, type EIP1193Provider } from "viem";
import { celo } from "wagmi/chains";
import { getWeb3AuthProvider } from "@/lib/web3auth-bridge";
import { friendlyTxError, sendContract } from "@/lib/wallet/send-contract";
import { useState, useCallback } from "react";
import { useWeb3Auth } from "@web3auth/modal/react";
import { usePrivy, useWallets } from "@privy-io/react-auth";
import { pickPrivyWallet } from "@/lib/auth/pick-privy-wallet";
import { reportClientError } from "@/lib/client-error";
import { useNoGas } from "@/contexts/no-gas-context";
import { isInsufficientGasError } from "@/lib/contract-error";

type WriteContractParams = {
  address: `0x${string}`;
  abi: Abi | readonly unknown[];
  functionName: string;
  args?: readonly unknown[];
  /** Most gas the call may take (see lib/wallet/send-contract.ts). */
  gasCap?: bigint;
};

/**
 * Drop-in replacement for wagmi's useWriteContract that also supports
 * Web3Auth users via a direct viem wallet client.
 *
 * Returns the same shape as wagmi's useWriteContract:
 *   { writeContract, writeContractAsync, data, isPending, error, reset }
 */
export function useUnifiedWriteContract() {
  const {
    writeContractAsync: wagmiWriteAsync,
    isPending: wagmiIsPending,
    reset: wagmiReset,
  } = useWriteContract();
  const { isConnected: wagmiIsConnected, connector } = useAccount();
  const { wallets: privyWallets } = useWallets();
  const { authenticated: privyAuthenticated } = usePrivy();
  const { provider: liveWeb3Auth, isConnected: web3AuthConnected } = useWeb3Auth();

  const { trigger: triggerNoGas } = useNoGas();

  const [hash, setHash] = useState<`0x${string}` | undefined>(undefined);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const signDirect = useCallback(
    (provider: EIP1193Provider, params: WriteContractParams) => sendContract(provider, params),
    [],
  );

  const writeContractAsync = useCallback(
    async (params: WriteContractParams): Promise<`0x${string}`> => {
      setError(null);
      const w3aProvider = ((web3AuthConnected ? liveWeb3Auth : null) ?? getWeb3AuthProvider()) as EIP1193Provider | null;

      if (w3aProvider) {
        setIsPending(true);
        try {
          const txHash = await signDirect(w3aProvider, params);
          setHash(txHash);
          return txHash;
        } catch (err) {
          const e = friendlyTxError(err);
          setError(e);
          reportClientError("write", e, { fn: params.functionName });
          if (isInsufficientGasError(e)) triggerNoGas({ force: true });
          throw e;
        } finally {
          setIsPending(false);
        }
      } else if (privyAuthenticated && pickPrivyWallet(privyWallets)) {
        // Privy player whose wallet isn't on the bridge yet (it is wired up
        // a moment after sign-in). Sign with their own Privy wallet, never a
        // wallet the browser injects, which wagmi may have auto-connected
        // and which is usually empty.
        setIsPending(true);
        try {
          const privyProvider = (await pickPrivyWallet(privyWallets)!
            .getEthereumProvider()
            .catch(() => null)) as EIP1193Provider | null;
          if (!privyProvider) {
            throw new Error("No wallet connected. Please reconnect your wallet and try again.");
          }
          const txHash = await signDirect(privyProvider, params);
          setHash(txHash);
          return txHash;
        } catch (err) {
          const e = friendlyTxError(err);
          setError(e);
          reportClientError("write:privy", e, { fn: params.functionName });
          if (isInsufficientGasError(e)) triggerNoGas({ force: true });
          throw e;
        } finally {
          setIsPending(false);
        }
      } else if (wagmiIsConnected) {
        setIsPending(true);
        try {
          // Browser wallets (MetaMask, MiniPay): the wallet only signs and
          // sends. Gas, fees and the nonce come from our public nodes, not
          // the wallet's own Celo RPC, which can be rate limited
          // ("Request exceeds defined limit" on eth_getBlockByNumber).
          const injected = (await connector?.getProvider?.().catch(() => null)) as EIP1193Provider | null;
          let txHash: `0x${string}`;
          if (injected?.request) {
            await injected
              .request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0xa4ec" }] })
              .catch(() => {});
            txHash = await signDirect(injected, params);
          } else {
            const { gasCap, ...call } = params;
            txHash = await wagmiWriteAsync({
              ...(call as Parameters<typeof wagmiWriteAsync>[0]),
              ...(gasCap != null ? { gas: gasCap } : {}),
              chainId: celo.id,
            });
          }
          setHash(txHash);
          return txHash;
        } catch (err) {
          const e = friendlyTxError(err);
          setError(e);
          reportClientError("write", e, { fn: params.functionName });
          if (isInsufficientGasError(e)) triggerNoGas({ force: true });
          throw e;
        } finally {
          setIsPending(false);
        }
      } else {
        // No live wagmi connection and no bridged provider (e.g. a wallet
        // connected through Privy's own "wallet" login, which wagmi never
        // registers a connector for). Sign directly against that wallet's
        // EIP-1193 provider instead of handing off to wagmi's writeContract,
        // which throws inside @wagmi/core when there's no real connection.
        setIsPending(true);
        try {
          const privyProvider = (await pickPrivyWallet(privyWallets)
            ?.getEthereumProvider()
            .catch(() => null)) as EIP1193Provider | null;
          if (!privyProvider) {
            throw new Error("No wallet connected. Please reconnect your wallet and try again.");
          }
          const txHash = await signDirect(privyProvider, params);
          setHash(txHash);
          return txHash;
        } catch (err) {
          const e = friendlyTxError(err);
          setError(e);
          reportClientError("write", e, { fn: params.functionName });
          if (isInsufficientGasError(e)) triggerNoGas({ force: true });
          throw e;
        } finally {
          setIsPending(false);
        }
      }
    },
    [wagmiWriteAsync, wagmiIsConnected, connector, privyWallets, privyAuthenticated, liveWeb3Auth, web3AuthConnected, signDirect, triggerNoGas]
  );

  const writeContract = useCallback(
    (params: WriteContractParams) => {
      writeContractAsync(params).catch(() => {});
    },
    [writeContractAsync]
  );

  const reset = useCallback(() => {
    setHash(undefined);
    setError(null);
    wagmiReset();
  }, [wagmiReset]);

  return {
    writeContract,
    writeContractAsync,
    data: hash,
    isPending: isPending || wagmiIsPending,
    error,
    reset,
  };
}
