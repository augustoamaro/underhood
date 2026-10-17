// Checks four claims from the advanced review against real React 19 in jsdom.
// Run from the repository root: node docs/evals/2026-10-17-react-learning/react-facts.mjs "$PWD"
import { createRequire } from "node:module";
const root = process.argv[2] ?? process.cwd();
const req = createRequire(`${root}/package.json`);
const { JSDOM } = req("jsdom");
const dom = new JSDOM("<!doctype html><div id=root></div>", { pretendToBeVisual: true });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, Node: dom.window.Node, IS_REACT_ACT_ENVIRONMENT: true });
const React = req("react");
const { createRoot } = req("react-dom/client");
const { act } = React;
const h = React.createElement;
const log = [];
const P = dom.window.Node.prototype;
const desc = (n) => n.nodeType === 3 ? JSON.stringify(n.data) : `<${n.nodeName.toLowerCase()}${n.textContent ? " " + JSON.stringify(n.textContent.slice(0, 12)) : ""}>`;
for (const m of ["insertBefore", "appendChild", "removeChild"]) {
  const orig = P[m];
  P[m] = function (a, b) { if (globalThis.__watch) log.push(`${m} ${desc(a)} into ${desc(this)}${b ? " before " + desc(b) : ""}`); return orig.call(this, a, b); };
}
(async () => {
  // (a) keyed rotate: which <li> moves?
  let rotate;
  function Item({ name }) { return h("li", null, name); }
  function List() { const [q, setQ] = React.useState(["Ana", "Bia", "Caio"]); rotate = () => setQ([q[2], q[0], q[1]]); return h("ul", null, q.map((n) => h(Item, { key: n, name: n }))); }
  const r1 = createRoot(document.createElement("div"));
  await act(async () => r1.render(h(List)));
  globalThis.__watch = true; log.length = 0;
  await act(async () => rotate());
  globalThis.__watch = false;
  console.log("(a) keyed rotate [Ana,Bia,Caio] -> [Caio,Ana,Bia], DOM operations:\n   " + log.join("\n   "));

  // (b) when is a ref attached, relative to later siblings being on the page?
  const order = [];
  const container = document.createElement("div"); document.body.appendChild(container);
  function RefApp() {
    return h("div", null,
      h("input", { ref: (el) => { if (el) order.push(`ref attached; input in document: ${document.contains(el)}; button already in DOM: ${!!container.querySelector("button")}`); } }),
      h("button", null, "Focus"));
  }
  const r2 = createRoot(container);
  await act(async () => r2.render(h(RefApp)));
  console.log("(b) " + order.join("; "));

  // (c) how ReactDOM writes disabled / checked / select value
  const c3 = document.createElement("div");
  const r3 = createRoot(c3);
  await act(async () => r3.render(h("div", null,
    h("input", { type: "checkbox", checked: false, onChange() {} }),
    h("input", { disabled: false, value: "", onChange() {} }),
    h("select", { value: "pro", onChange() {} }, h("option", { value: "free" }, "Free"), h("option", { value: "pro" }, "Pro")),
    h("button", { onClick() {} }, "b"))));
  const [cb, tx] = c3.querySelectorAll("input"); const sel = c3.querySelector("select"); const btn = c3.querySelector("button");
  console.log(`(c) checkbox checked attr: ${cb.getAttribute("checked")} prop: ${cb.checked}; text input has disabled attr: ${tx.hasAttribute("disabled")}; select has value attr: ${sel.hasAttribute("value")} (value prop ${sel.value}); button onclick attr: ${btn.getAttribute("onclick")}`);

  // (d) setting the same value after an earlier update: does the body run again?
  let renders = 0, setN;
  function Timer() { const [n, s] = React.useState(0); setN = s; renders++; return h("p", null, n); }
  const r4 = createRoot(document.createElement("div"));
  await act(async () => r4.render(h(Timer)));
  const before = renders;
  await act(async () => setN(1));
  const afterFirst = renders;
  await act(async () => setN(1));
  console.log(`(d) renders: mount=${before}, after setN(1)=${afterFirst}, after a second setN(1)=${renders} (a higher number means React called the component again before bailing out)`);
})();
