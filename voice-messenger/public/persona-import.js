const personaFileLimit = 128 * 1024;

function readPersonaDocument(markdown, filename) {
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
  const heading = body.match(/^# (.+)$/m)?.[1]?.trim();
  const fallbackName = filename.replace(/(?:\.md|\.txt)+$/i, "").replace(/[_-]+/g, " ").trim();
  const useHeading = heading && !/^(role|persona|instructions?|voice|style|characteristics|additional instructions)$/i.test(heading);
  const legacyConfucian = /\bconfu[cs]ian\b/i.test(fallbackName) || (body.includes("ci da er yi") && body.includes("wen er li"));
  const fileEra = body.match(/^Era and place:\s*(.+)$/mi)?.[1]?.trim();
  const styleSection = body.match(/^#{1,3}[ \t]+(?:style|voice|characteristics|additional instructions)[ \t]*\n([\s\S]*?)(?=\n#{1,3}[ \t]|(?![\s\S]))/mi)?.[1];
  let style = styleSection ?? body;
  if (!styleSection && useHeading) style = style.replace(/^# .+\n?/m, "");
  style = style.split(/(?:^|\n)The message to rewrite\b/i)[0].trim();
  if (styleSection && style.startsWith("{{")) style = body;
  return {
    name: metadata.name || (legacyConfucian ? "Confucian" : (useHeading ? heading : fallbackName)),
    era: metadata.era || metadata.era_place || (fileEra && !fileEra.includes("{{") ? fileEra : "") || (legacyConfucian ? "State of Lu · Spring and Autumn period" : ""),
    description: metadata.description || (legacyConfucian ? "Short, balanced clauses with a calm, discerning voice." : ""),
    style,
  };
}

function openPersonaUpload(onUpload) {
  const fields = document.createElement("div");
  fields.className = "dialog-fields";
  const fileError = document.createElement("p");
  fileError.className = "dialog-error";
  fileError.setAttribute("role", "alert");
  const formFields = {};
  for (const [name, labelText, control] of [
    ["file", "Persona file", "input"],
    ["name", "Name", "input"],
    ["era", "Era and place", "input"],
    ["description", "Description", "textarea"],
    ["visibility", "Visibility", "select"],
  ]) {
    const label = document.createElement("label");
    label.textContent = labelText;
    const field = document.createElement(control);
    field.name = name;
    label.append(field);
    fields.append(label);
    if (name === "file") fields.append(fileError);
    formFields[name] = field;
  }
  const { file, name, era, description, visibility } = formFields;
  file.type = "file";
  file.accept = ".md,.txt,text/markdown,text/plain";
  file.required = true;
  name.required = true;
  name.maxLength = 80;
  era.maxLength = 120;
  description.maxLength = 400;
  description.rows = 2;
  visibility.add(new Option("Private · only you can use it", "private"));
  visibility.add(new Option("Shared · visible in the marketplace", "shared"));
  let documentRead;
  file.addEventListener("change", () => {
    const selected = file.files[0];
    fileError.textContent = "";
    if (!selected) return;
    if (selected.size > personaFileLimit) {
      documentRead = null;
      fileError.textContent = "Choose a file under 128 KB.";
      return;
    }
    documentRead = selected.text().then((markdown) => {
      if (file.files[0] !== selected) return null;
      const entry = readPersonaDocument(markdown, selected.name);
      name.value = entry.name.slice(0, 80);
      era.value = entry.era.slice(0, 120);
      description.value = entry.description.slice(0, 400);
      return entry;
    }).catch(() => null);
  });
  showDialog({
    title: "Upload persona",
    content: fields,
    action: "Upload",
    onSubmit: async (values) => {
      if (file.files[0].size > personaFileLimit) throw new Error("Choose a file under 128 KB.");
      const entry = await documentRead;
      if (!entry?.style) throw new Error("The file needs some voice instructions.");
      const result = await api("/personas", {
        method: "POST",
        body: JSON.stringify({
          name: values.name, era_place: values.era, description: values.description,
          visibility: values.visibility, prompt_content: entry.style,
        }),
      });
      await onUpload(result);
    },
  });
}
