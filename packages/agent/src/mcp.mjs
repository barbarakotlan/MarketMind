import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { tools } from "./tools.mjs";
import { symbols } from "./demo.mjs";
import { version } from "../package.json";

export async function serve(run, api) {
  const server = new McpServer(
    { name: "marketmind", version },
    {
      instructions:
        "Read-only US equity research. State the source and dates. Lessons always use simulated data. Demo symbols: " +
        symbols.join(", ") +
        ".",
    },
  );
  for (const [name, { description, schema }] of Object.entries(tools)) {
    const offline = !api || name === "learn";
    server.registerTool(
      "marketmind_" + name,
      {
        description:
          description +
          (offline
            ? " Simulated snapshot only: " + symbols.join(", ") + "."
            : " Uses the configured MarketMind API."),
        inputSchema: schema,
        annotations: {
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: !offline,
        },
      },
      async (args) => {
        try {
          const result = await run(name, args);
          return {
            structuredContent: result,
            content: [{ type: "text", text: JSON.stringify(result) }],
          };
        } catch (error) {
          return {
            isError: true,
            content: [{ type: "text", text: error.message }],
          };
        }
      },
    );
  }
  await server.connect(new StdioServerTransport());
}
