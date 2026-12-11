// Serve the built site (../_site) for a local look: node qa/serve.mjs [port], default 8765.
import { startServer } from "./server.mjs";

const { origin } = await startServer(Number(process.argv[2] ?? 8765));
console.log(`Serving _site at ${origin}`);
