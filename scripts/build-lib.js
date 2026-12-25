import { mkdirSync, rmSync, cpSync, copyFileSync, readFileSync, writeFileSync } from "fs";
import { fileURLToPath } from "url";
import path from "path";
import * as esbuild from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const nodeModules = path.join(root, "node_modules");
const lib = path.join(root, "lib");

rmSync(lib, { recursive: true, force: true });
mkdirSync(lib, { recursive: true });

function read(relPath) {
	return readFileSync(path.join(nodeModules, relPath), "utf8");
}

// esbuild-bundle a single entry to a JS string, in memory (no intermediate files).
async function bundleToString(contents) {
	const result = await esbuild.build({
		stdin: { contents, resolveDir: nodeModules, loader: "js" },
		bundle: true,
		minify: true,
		format: "iife",
		write: false,
	});
	return result.outputFiles[0].text;
}

// --- simple.css (github:mlitwin/simple-css): standalone, for plain pages
// (home/blog/resume/404). It is all in @layer simple, so every unlayered
// stylesheet after it (katex, prism, site.css) wins regardless of order. ---
const simpleCss = read("simple-css/simple.css");
writeFileSync(path.join(lib, "simple.css"), simpleCss);

// --- KaTeX fonts: referenced by relative "fonts/..." url()s in katex.min.css,
// so they must sit next to whatever CSS file embeds those rules. ---
cpSync(
	path.join(nodeModules, "katex/dist/fonts"),
	path.join(lib, "fonts"),
	{ recursive: true }
);

// --- post.css: simple.css + katex + prism theme, concatenated for post pages.
// simple.css is layered, so katex/prism override it wherever they overlap. ---
const katexCss = read("katex/dist/katex.min.css");
const prismCss = read("prismjs/themes/prism-okaidia.css");
// Video.js's global.css is tiny; it lets players reserve their layout before
// the opt-in media-*.js bundles below upgrade the custom elements.
const videojsGlobalCss = read("@videojs/html/dist/default/define/global.css");
writeFileSync(
	path.join(lib, "post.css"),
	[simpleCss, katexCss, prismCss, videojsGlobalCss].join("\n")
);

// --- vendor.js: katex + katex-auto-render + prism + heading-anchors,
// concatenated for post pages. Order matters:
//   1. katex.min.js before katex-auto-render.min.js (auto-render needs
//      window.katex to already exist).
//   2. the heading-id-assignment snippet before heading-anchors: the
//      HeadingAnchors custom element only picks up headings that already
//      have an [id] at the moment it's defined (customElements.define
//      upgrades already-parsed elements synchronously), so ids must be
//      assigned before that line runs.
const katexJs = read("katex/dist/katex.min.js");
const katexAutoRenderJs = read("katex/dist/contrib/auto-render.min.js");

const prismJs = await bundleToString(`
	import "prismjs";
	import "prismjs/components/prism-bash.js";
	import "prismjs/components/prism-python.js";
	import "prismjs/components/prism-json.js";
	import "prismjs/components/prism-yaml.js";
	import "prismjs/components/prism-hcl.js";
`);

// heading-anchors.js ends in `export { HeadingAnchors }`, which is a syntax
// error outside a module. Bundling it to iife drops the export (nothing
// in this entry consumes it) and yields a plain script that still
// self-registers via its own top-level `HeadingAnchors.register()` call.
const headingAnchorsJs = await bundleToString(
	`import "@zachleat/heading-anchors/heading-anchors.js";`
);

const assignHeadingIds = `
(function () {
	document.querySelectorAll("heading-anchors h2, heading-anchors h3, heading-anchors h4, heading-anchors h5, heading-anchors h6")
		.forEach(function (heading) {
			if (!heading.id) {
				heading.id = heading.textContent
					.trim()
					.toLowerCase()
					.replace(/[^a-z0-9]+/g, "-")
					.replace(/(^-|-$)/g, "");
			}
		});
})();
`;

writeFileSync(
	path.join(lib, "vendor.js"),
	[katexJs, katexAutoRenderJs, prismJs, assignHeadingIds, headingAnchorsJs].join("\n;\n")
);

// --- media-audio.js / media-video.js: Video.js 10 player + default skin
// (skin CSS is inlined in the JS). Opt-in per page, not part of vendor.js —
// each is a few hundred KB and most posts have no media. ---
writeFileSync(
	path.join(lib, "media-audio.js"),
	await bundleToString(`
	import "@videojs/html/audio/player";
	import "@videojs/html/audio/skin";
`)
);
writeFileSync(
	path.join(lib, "media-video.js"),
	await bundleToString(`
	import "@videojs/html/video/player";
	import "@videojs/html/video/skin";
`)
);

console.log("lib/ built.");
