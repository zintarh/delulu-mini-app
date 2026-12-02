import type { Web3AuthContextConfig } from "@web3auth/modal/react";
import { WEB3AUTH_NETWORK } from "@web3auth/modal";
const HIDDEN = { showOnModal: false } as const;

export const web3AuthContextConfig: Web3AuthContextConfig = {
  web3AuthOptions: {
    clientId: process.env.NEXT_PUBLIC_WEB3AUTH_CLIENT_ID!,
    web3AuthNetwork:
      process.env.NEXT_PUBLIC_WEB3AUTH_NETWORK === "sapphire_devnet"
        ? WEB3AUTH_NETWORK.SAPPHIRE_DEVNET
        : WEB3AUTH_NETWORK.SAPPHIRE_MAINNET,
    chains: [
      {
        chainNamespace: "eip155",
        chainId: "0xa4ec",
        // Its own node, not the app's Alchemy key. That key is shared by every
        // read in the app, and when it hit its rate limit, signing broke too
        // ("Request exceeds defined limit" on submitProof).
        rpcTarget: process.env.NEXT_PUBLIC_WALLET_RPC_URL || "https://forno.celo.org",
        displayName: "Celo Mainnet",
        ticker: "CELO",
        tickerName: "Celo",
        blockExplorerUrl: "https://celoscan.io",
        logo: "https://cryptologos.cc/logos/celo-celo-logo.png",
      },
    ],
    defaultChainId: "0xa4ec",
    // Lets people take their wallet to MetaMask (Flow State voting). Also needs
    // "Key export" switched on in the Web3Auth dashboard for this project.
    // (loginMode is set by the auth connector itself.)
    // "auto-approve": the app signs for the player, no confirm screen. This
    // is what Web3Auth does when nothing is set. "modal" (26 Nov) put a Sign
    // screen in front of every transaction, which players didn't expect, and
    // taps on it inside our sheets often did nothing.
    walletServicesConfig: {
      enableKeyExport: true,
      confirmationStrategy: "auto-approve",
      modalZIndex: 2147483000,
    } as Web3AuthContextConfig["web3AuthOptions"]["walletServicesConfig"],
    modalConfig: {
      connectors: {
        auth: {
          label: "auth",
          loginMethods: {
            google:    HIDDEN,
            twitter:   HIDDEN,
            facebook:  HIDDEN,
            discord:   HIDDEN,
            apple:     HIDDEN,
            github:    HIDDEN,
            reddit:    HIDDEN,
            twitch:    HIDDEN,
            linkedin:  HIDDEN,
            line:      HIDDEN,
            kakao:     HIDDEN,
            wechat:    HIDDEN,
          },
        },
      },
    },
  },
};
