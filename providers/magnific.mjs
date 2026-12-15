// Magnific adapter: stub for phase A. Magnific has no API key here: it runs through its MCP tools inside a Claude
// session (credits logged, and every creation deleted from the site and its trash after download). A Node adapter
// cannot call MCP tools, so phase B will have the skill drive the MCP tools and hand the files to this contract.
const notYet = (job) => async () => {
  throw new Error(`magnific.${job}: not implemented in phase A (Magnific runs through its MCP tools); set provider to "fal"`);
};

/** @returns {import("./contract.mjs").Provider} */
export function createProvider() {
  return { voice: notYet("voice"), music: notYet("music"), sfx: notYet("sfx"), image: notYet("image"), imageTo3d: notYet("imageTo3d") };
}
