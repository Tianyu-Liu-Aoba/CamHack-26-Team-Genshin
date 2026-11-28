const personaFileLimit = 128 * 1024;
const personaBatchLimit = 20;

function readPersonaDocument(markdown) {
  let body = markdown.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").trim();
  const metadata = {};
  const frontmatter = body.match(/^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/);
  if (frontmatter) {
    for (const line of frontmatter[1].split("\n")) {
      const field = line.match(/^(name|era|era_place|description):[ \t]*(.+)$/i);
      if (field) metadata[field[1].toLowerCase()] = field[2].trim().replace(/^(["'])(.*)\1$/, "$2");
    }
    body = body.slice(frontmatter[0].length).trim();
  }
  const fileEra = body.match(/^Era and place:\s*(.+)$/mi)?.[1]?.trim();
  return {
    name: metadata.name,
    era: metadata.era || metadata.era_place || (fileEra && !fileEra.includes("{{") ? fileEra : ""),
    description: metadata.description,
    style: body,
  };
}

function openPersonaUpload(onUpload) {
  const fields = document.createElement("div");
  fields.className = "dialog-fields";
  const file = document.createElement("input");
  file.type = "file";
  file.accept = ".md,.txt,text/markdown,text/plain";
  file.multiple = true;
  file.hidden = true;

  const picker = document.createElement("div");
  picker.className = "persona-file-picker";
  const choose = document.createElement("button");
  choose.className = "persona-choose-files";
  choose.type = "button";
  choose.append(icon("upload"), "Choose files");
  choose.setAttribute("aria-describedby", "persona-file-status");
  choose.addEventListener("click", () => file.click());
  const status = document.createElement("p");
  status.id = "persona-file-status";
  status.className = "persona-file-status";
  status.setAttribute("role", "status");
  const hint = `Markdown or text · up to ${personaBatchLimit} files`;
  status.textContent = hint;
  const names = document.createElement("ul");
  names.className = "persona-file-list";
  names.setAttribute("aria-label", "Selected files");
  names.hidden = true;
  picker.append(choose, status, names, file);

  const label = document.createElement("label");
  label.textContent = "Visibility";
  const visibility = document.createElement("select");
  visibility.name = "visibility";
  visibility.add(new Option("Private · only you can use it", "private"));
  visibility.add(new Option("Shared · visible in the marketplace", "shared"));
  label.append(visibility);
  fields.append(picker, label);

  file.addEventListener("change", () => {
    const count = file.files.length;
    status.textContent = count === 0 ? hint : `${count} ${count === 1 ? "file" : "files"} selected`;
    const items = Array.from(file.files).slice(0, personaBatchLimit).map((selected) => {
      const item = document.createElement("li");
      item.textContent = selected.name;
      return item;
    });
    names.replaceChildren(...items);
    names.hidden = count === 0;
  });

  showDialog({
    title: "Upload personas",
    content: fields,
    action: "Upload",
    onSubmit: async (values) => {
      const selected = Array.from(file.files);
      if (selected.length === 0 || selected.length > personaBatchLimit) {
        throw new Error(`Choose between 1 and ${personaBatchLimit} files.`);
      }
      choose.disabled = true;
      visibility.disabled = true;
      try {
        const personas = await Promise.all(selected.map(readPersonaFile));
        const result = await api("/personas/batch", {
          method: "POST",
          body: JSON.stringify({ visibility: values.visibility, personas }),
        });
        await onUpload(result);
      } finally {
        choose.disabled = false;
        visibility.disabled = false;
      }
    },
  });
}

async function readPersonaFile(file) {
  if (file.size > personaFileLimit) throw new Error(`${file.name}: Choose a file 128 KB or smaller.`);
  const markdown = await file.text().catch(() => {
    throw new Error(`${file.name}: Could not read this file.`);
  });
  const { name, era, description, style } = readPersonaDocument(markdown);
  if (!style) throw new Error(`${file.name}: Add some voice notes.`);
  return { filename: file.name, name, era_place: era, description, prompt_content: style };
}
