import {build} from "esbuild";
import {writeFileSync} from "node:fs";
const {outputFiles} = await build({
  stdin: {contents: 'import {createRoot} from "react-dom/client"; import Page from "./app/page"; createRoot(document.querySelector("main-root")).render(<Page/>);', resolveDir: process.cwd(), loader:"tsx"},
  jsx:"automatic", bundle:true, minify:true, write:false, outfile:"out/camera.js"
});
const extract = ext => outputFiles.find(file => file.path.endsWith(ext)).text;
writeFileSync("camera.html", `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Gym AI | Camera preview</title><style>${extract(".css")}</style><body><main-root></main-root><script>${extract(".js").replaceAll("</script", "<\\/script")}</script></body></html>`);
