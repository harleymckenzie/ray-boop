import { readFileSync, readdirSync, existsSync } from "fs";
import { join, extname } from "path";
import { Icon } from "@raycast/api";

interface CustomScriptMetadata {
  api?: number;
  name: string;
  description: string;
  author: string;
  icon: string;
  tags: string;
  category?: string;
}

export interface CustomScript {
  metadata: {
    name: string;
    description: string;
    author: string;
    icon: string | Icon;
    tags: string;
    category: string;
  };
  main: (state: { text: string; postError: (message: string) => void; postInfo: (message: string) => void }) => void;
}

function parseMetadataHeader(source: string): CustomScriptMetadata | null {
  const match = source.match(/\/\*\*\s*([\s\S]*?)\s*\*\*\//);
  if (!match) return null;

  try {
    const json = JSON.parse(match[1]);
    if (!json.name) return null;
    return {
      api: json.api,
      name: json.name,
      description: json.description || "",
      author: json.author || "Custom",
      icon: json.icon || "star",
      tags: json.tags || "",
      category: json.category,
    };
  } catch {
    return null;
  }
}

// Build a case-insensitive lookup from Raycast's Icon enum
const iconLookup = new Map<string, Icon>();
for (const [key, value] of Object.entries(Icon)) {
  iconLookup.set(key.toLowerCase(), value as Icon);
}

function resolveIcon(icon: string): string | Icon {
  if (/\p{Extended_Pictographic}/u.test(icon)) return icon;
  // Try matching against Raycast's Icon enum (case-insensitive)
  const match = iconLookup.get(icon.toLowerCase());
  if (match) return match;
  return Icon.Bolt;
}

function compileScript(
  source: string,
): ((state: { text: string; postError: (msg: string) => void; postInfo: (msg: string) => void }) => void) | null {
  // Strip the metadata comment and any export keywords so we can eval it
  const cleaned = source
    .replace(/\/\*\*[\s\S]*?\*\*\//, "")
    .replace(/export\s+function\s+main/, "function main");

  try {
    // Create a function that returns the main function
    const wrapper = new Function(`
      ${cleaned}
      return main;
    `);
    return wrapper();
  } catch {
    return null;
  }
}

export function loadCustomScripts(directoryPath: string): Map<string, CustomScript> {
  const scripts = new Map<string, CustomScript>();

  if (!directoryPath || !existsSync(directoryPath)) {
    return scripts;
  }

  let files: string[];
  try {
    files = readdirSync(directoryPath);
  } catch {
    return scripts;
  }

  for (const file of files) {
    if (extname(file) !== ".js") continue;

    const filePath = join(directoryPath, file);
    let source: string;
    try {
      source = readFileSync(filePath, "utf-8");
    } catch {
      continue;
    }

    const metadata = parseMetadataHeader(source);
    if (!metadata) continue;

    const mainFn = compileScript(source);
    if (!mainFn) continue;

    const key = `custom_${file.replace(/\.js$/, "")}`;
    scripts.set(key, {
      metadata: {
        name: metadata.name,
        description: metadata.description,
        author: metadata.author,
        icon: resolveIcon(metadata.icon),
        tags: metadata.tags,
        category: metadata.category || "custom",
      },
      main: mainFn,
    });
  }

  return scripts;
}
