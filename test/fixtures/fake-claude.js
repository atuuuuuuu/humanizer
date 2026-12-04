#!/usr/bin/env node
// Stands in for the claude CLI: echoes one rewrite for index 1 plus one unrequested index.
let s = "";
process.stdin.on("data", (d) => (s += d)).on("end", () => {
  console.log(JSON.stringify({ is_error: false, structured_output: { rewrites: [{ index: 1, text: " plain " }, { index: 0, text: "sneaky" }] } }));
});
