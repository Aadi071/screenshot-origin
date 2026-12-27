import { find, type Found } from "../find.js";

const list = document.querySelector("ul")!;
const drop = document.querySelector<HTMLElement>("#drop")!;
const input = document.querySelector("input")!;

async function inspect(file: Blob): Promise<Found> {
  const image = await createImageBitmap(file);
  const { width, height } = image;
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, width, height);
  context.drawImage(image, 0, 0);
  image.close();
  return find(context.getImageData(0, 0, width, height));
}

function element(name: string, ...content: (string | Node)[]): HTMLElement {
  const made = document.createElement(name);
  made.append(...content);
  return made;
}

function describe({ origin, reason }: Found): HTMLElement {
  if (!origin) return element("p", `No code found. ${reason}.`);
  const { commit, changed, page, width, height } = origin;
  const note = changed ? [element("small", "The build had changes that are not in this commit")] : [];
  const rows: [string, (string | Node)[]][] = [
    ["Commit", [commit ?? "not known", ...note]],
    ["Page", [page]],
    ["Window", [`${width} x ${height}`]],
  ];
  return element("dl", ...rows.flatMap(([name, value]) => [element("dt", name), element("dd", ...value)]));
}

async function show(files: Iterable<File>): Promise<void> {
  for (const file of files) {
    const answer = await inspect(file).then(describe, () => element("p", "This file is not a picture that the browser can open."));
    const picture = Object.assign(new Image(), { alt: "", src: URL.createObjectURL(file) });
    picture.onload = picture.onerror = () => URL.revokeObjectURL(picture.src);
    list.prepend(element("li", picture, element("div", element("h2", file.name), answer)));
  }
}

input.addEventListener("change", async () => {
  const files = [...input.files!];
  // The same file can then be chosen again.
  input.value = "";
  await show(files);
});
addEventListener("paste", ({ clipboardData }) => show(clipboardData?.files ?? []));
// The whole page takes the picture. Otherwise, the browser would open one that misses the box.
for (const name of ["dragover", "dragleave", "drop"] as const) {
  addEventListener(name, (event) => {
    event.preventDefault();
    drop.classList.toggle("over", name === "dragover");
    if (name === "drop") void show(event.dataTransfer?.files ?? []);
  });
}
