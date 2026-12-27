function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
}

function validUid(value) {
  return /^\d{8,20}$/.test(value) && BigInt(value) <= 18446744073709551615n;
}

function statusNoticeText(node, text, tone) {
  node.dataset.tone = tone(text);
  node.innerHTML = '<span class="inventory-status-icon" aria-hidden="true"></span>'+escapeHtml(text);
}

// Each caller keeps its existing response and error policy. Tokens are read
// at dispatch time and are never stored in this shared transport.
async function localRequest(path, body, token, {failed="读取服务不可用", invalid, noStore=false}={}) {
  const options = body ? {method:"POST", headers:{"Content-Type":"application/json","X-Keke-Inventory":token || ""}, body:JSON.stringify(body)} : {};
  if (!body || noStore) options.cache = "no-store";
  const response = await fetch(path,options);
  let data;
  try { data = await response.json(); }
  catch (error) {
    if (invalid) throw Error(invalid);
    if (response.ok && invalid !== null) throw error;
    data = {};
  }
  if (!response.ok) throw Error(data.error || failed);
  return data;
}

// Shared DOM updates. Never replace a focused control just to mark a selection.
function markSelected(button, active) {
  button.classList.toggle("is-active",active);
  if (button.getAttribute("aria-pressed") !== String(active)) button.setAttribute("aria-pressed",active);
}

// Only items from the current immutable snapshot can reuse a node. Each
// renderer returns exactly one root element. Filtered nodes stay detached.
function cardList(grid, rows, render, revision, empty = "") {
  if (!grid.cardList || grid.cardList.revision !== revision) {
    grid.replaceChildren();
    grid.cardList = {revision, nodes:new Map(), rows:[]};
  }
  const list = grid.cardList;
  const {nodes} = list;
  if (!rows.length) {
    if (list.rows.length || !grid.firstChild) grid.innerHTML = empty;
  } else if (list.rows.length !== rows.length || rows.some((item,i)=>item !== list.rows[i])) {
    if (!list.rows.length) grid.replaceChildren();
    const keep = new Set(rows);
    for (const item of list.rows) if (!keep.has(item)) nodes.get(item).remove();
    const added = rows.filter(item=>!nodes.has(item));
    if (added.length) {
      const template = document.createElement("template");
      template.innerHTML = added.map(render).join("");
      const children = [...template.content.children];
      added.forEach((item,i)=>nodes.set(item,children[i]));
      if (!grid.firstChild && added.length === rows.length) grid.append(template.content);
    }
    let next = grid.firstElementChild;
    for (const item of rows) {
      const node = nodes.get(item);
      if (node === next) next = next.nextElementSibling;
      else grid.insertBefore(node,next);
    }
  }
  list.rows = rows;
  return nodes;
}

const motionPreference = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
function reducedMotion() {
  return motionPreference?.matches;
}

// CSS handles its own transitions. Stop only the app's active Web Animations.
motionPreference?.addEventListener?.("change", event => {
  if (event.matches) for (const animation of document.getAnimations()) {
    if (animation.id === "keke-reveal") animation.cancel();
  }
});

// Keep motion interruptible and out of the synchronous action path.
function revealChange(node, x = 0, y = 5) {
  node?.revealAnimation?.cancel();
  if (!node?.animate || document.body.inert || document.body.classList.contains("guide-demo") || reducedMotion()) return;
  node.revealAnimation = node.animate([
    {opacity:.48, translate:x + "px " + y + "px"}, {opacity:1, translate:"0 0"}
  ], {id:"keke-reveal", duration:185, easing:"cubic-bezier(.2,.75,.25,1)"});
}
