import "dotenv/config";
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  sendAndConfirmTransaction,
  LAMPORTS_PER_SOL,
} from "@solana/web3.js";
import fs from "fs";
import path from "path";

const RPC_URL =
  process.env.SOLIEUM_RPC_URL || "https://rpc.testnet.solieum.com/solana";
const KEYPAIR_PATH =
  process.env.SOLIEUM_KEYPAIR_PATH || path.join(process.cwd(), "sender.json");
const RECIPIENT_ADDRESS =
  process.env.SOLIEUM_RECIPIENT || "11111111111111111111111111111111";

function loadOrCreateKeypair(filePath: string): Keypair {
  if (fs.existsSync(filePath)) {
    const raw = JSON.parse(fs.readFileSync(filePath, "utf8"));
    if (Array.isArray(raw) && raw.length >= 64) {
      return Keypair.fromSecretKey(Uint8Array.from(raw));
    }
    throw new Error(`Invalid keypair format in ${filePath}`);
  }
  const kp = Keypair.generate();
  const secretArr = Array.from(kp.secretKey ?? []);
  if (secretArr.length === 0) {
    throw new Error("Keypair.generate() did not return a secretKey.");
  }
  fs.writeFileSync(filePath, JSON.stringify(secretArr));
  console.log("Generated new keypair at:", filePath);
  return kp;
}

async function main() {
  const connection = new Connection(RPC_URL, {
    commitment: "processed",
    confirmTransactionInitialTimeout: 60000,
  });

  const sender = loadOrCreateKeypair(KEYPAIR_PATH);
  const recipient = new PublicKey(RECIPIENT_ADDRESS);

  console.log("RPC URL:", RPC_URL);
  console.log("Sender:", sender.publicKey.toBase58());
  console.log("Recipient:", recipient.toBase58());

  const initialBalance = await connection.getBalance(sender.publicKey, "processed");
  console.log(
    "Initial sender balance (SOL):",
    initialBalance / LAMPORTS_PER_SOL
  );

  if (initialBalance === 0) {
    console.warn("Balance is 0. Fund the sender from faucet.solieum.com/testnet/ first.");
    return;
  }

  const transferAmountLamports = Math.floor(0.01 * LAMPORTS_PER_SOL);
  const validTx = new Transaction().add(
    SystemProgram.transfer({
      fromPubkey: sender.publicKey,
      toPubkey: recipient,
      lamports: transferAmountLamports,
    })
  );

  const signature = await sendAndConfirmTransaction(
    connection,
    validTx,
    [sender],
    { commitment: "processed" }
  );
  console.log("Transfer confirmed. Signature:", signature);

  const txDetails = await connection.getTransaction(signature, {
    commitment: "confirmed",
    maxSupportedTransactionVersion: 0,
  });
  console.log("Chain slot:", txDetails?.slot);
  console.log("Tx meta error:", txDetails?.meta?.err ?? null);

  const afterBalance = await connection.getBalance(sender.publicKey, "processed");
  console.log("After balance (SOL):", afterBalance / LAMPORTS_PER_SOL);

  const impossibleLamports = afterBalance + 10 * LAMPORTS_PER_SOL;
  const failingTx = new Transaction().add(
    SystemProgram.transfer({
      fromPubkey: sender.publicKey,
      toPubkey: recipient,
      lamports: impossibleLamports,
    })
  );

  try {
    await sendAndConfirmTransaction(connection, failingTx, [sender], {
      commitment: "processed",
    });
    console.error("Unexpected: failing transaction succeeded.");
  } catch (err: unknown) {
    console.log("Expected failure caught from Solieum:");
    if (err instanceof Error) {
      console.log("Message:", err.message);
      const anyErr = err as { logs?: string[] };
      if (anyErr.logs?.length) {
        console.log("Logs:", anyErr.logs.join("\n"));
      }
    } else {
      console.log(err);
    }
  }
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
