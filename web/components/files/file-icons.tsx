import {
  File, Folder, Image as ImageIcon, FileText, FileAudio, FileVideo, FileArchive,
  FileSpreadsheet, Presentation, FileCode, Box, PenTool,
  Terminal as TerminalIcon, Database, Type as TypeIcon, Link,
} from "@/components/icons";

// File types by extension and the icon for each, shared by the Files app
// and the composer's Files picker.

const IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "gif", "svg", "webp", "bmp", "ico", "avif"]);

export function isImageFile(name: string): boolean {
  const ext = name.split(".").pop()?.toLowerCase() || "";
  return IMAGE_EXTENSIONS.has(ext);
}

const TEXT_EXTENSIONS = new Set([
  "txt", "md", "markdown", "json", "xml", "html", "htm", "css", "js", "ts",
  "jsx", "tsx", "py", "rb", "java", "c", "cpp", "h", "hpp", "go", "rs",
  "sh", "bash", "zsh", "yaml", "yml", "toml", "ini", "cfg", "conf", "env",
  "log", "csv", "tsv", "sql", "graphql", "vue", "svelte", "astro", "php", "pl",
  "swift", "kt", "scala", "r", "lua", "vim",
]);

export function isTextFile(name: string): boolean {
  const ext = name.split(".").pop()?.toLowerCase() || "";
  const baseName = name.toLowerCase();
  return TEXT_EXTENSIONS.has(ext) || ["dockerfile", "makefile", "readme", "license", "changelog"].includes(baseName);
}

const AUDIO_EXTENSIONS = new Set(["mp3", "wav", "ogg", "flac", "aac", "m4a", "wma", "opus"]);
export function isAudioFile(name: string): boolean {
  const ext = name.split(".").pop()?.toLowerCase() || "";
  return AUDIO_EXTENSIONS.has(ext);
}

const VIDEO_EXTENSIONS = new Set(["mp4", "webm", "ogv", "mov", "avi", "mkv", "m4v"]);
export function isVideoFile(name: string): boolean {
  const ext = name.split(".").pop()?.toLowerCase() || "";
  return VIDEO_EXTENSIONS.has(ext);
}

const PDF_EXTENSIONS = new Set(["pdf"]);
export function isPdfFile(name: string): boolean {
  const ext = name.split(".").pop()?.toLowerCase() || "";
  return PDF_EXTENSIONS.has(ext);
}

const VECTOR_EXTENSIONS = new Set(["svg", "ai", "eps", "ps", "sketch", "fig", "xd", "gvdesign"]);
function isVectorFile(name: string): boolean {
  const ext = name.split(".").pop()?.toLowerCase() || "";
  return VECTOR_EXTENSIONS.has(ext);
}

const THREE_D_EXTENSIONS = new Set([
  "obj", "fbx", "gltf", "glb", "stl", "3mf", "step", "stp", "iges", "igs",
  "blend", "3ds", "dae", "usdz", "usd", "usda", "usdc", "ply", "wrl",
  "c4d", "max", "ma", "mb", "dwg", "dxf",
]);
function is3DFile(name: string): boolean {
  const ext = name.split(".").pop()?.toLowerCase() || "";
  return THREE_D_EXTENSIONS.has(ext);
}

const EXECUTABLE_EXTENSIONS = new Set([
  "exe", "msi", "dmg", "app", "appimage", "deb", "rpm", "snap", "flatpak",
  "bat", "cmd", "com", "scr", "ps1", "apk", "ipa", "jar", "run",
]);
function isExecutableFile(name: string): boolean {
  const ext = name.split(".").pop()?.toLowerCase() || "";
  return EXECUTABLE_EXTENSIONS.has(ext);
}

const ARCHIVE_EXTENSIONS = new Set([
  "zip", "rar", "7z", "tar", "gz", "bz2", "xz", "zst", "lz", "lzma",
  "tgz", "tbz2", "txz", "cab", "iso", "img",
]);
function isArchiveFile(name: string): boolean {
  const ext = name.split(".").pop()?.toLowerCase() || "";
  return ARCHIVE_EXTENSIONS.has(ext);
}

const SPREADSHEET_EXTENSIONS = new Set(["xls", "xlsx", "ods", "numbers"]);
function isSpreadsheetFile(name: string): boolean {
  const ext = name.split(".").pop()?.toLowerCase() || "";
  return SPREADSHEET_EXTENSIONS.has(ext);
}

const PRESENTATION_EXTENSIONS = new Set(["ppt", "pptx", "odp", "key"]);
function isPresentationFile(name: string): boolean {
  const ext = name.split(".").pop()?.toLowerCase() || "";
  return PRESENTATION_EXTENSIONS.has(ext);
}

const WORD_DOCUMENT_EXTENSIONS = new Set(["doc", "docx", "odt", "rtf"]);
function isWordDocumentFile(name: string): boolean {
  const ext = name.split(".").pop()?.toLowerCase() || "";
  return WORD_DOCUMENT_EXTENSIONS.has(ext);
}

const FONT_EXTENSIONS = new Set(["ttf", "otf", "woff", "woff2", "eot"]);
function isFontFile(name: string): boolean {
  const ext = name.split(".").pop()?.toLowerCase() || "";
  return FONT_EXTENSIONS.has(ext);
}

const DATABASE_EXTENSIONS = new Set(["db", "sqlite", "sqlite3", "mdb", "accdb"]);
function isDatabaseFile(name: string): boolean {
  const ext = name.split(".").pop()?.toLowerCase() || "";
  return DATABASE_EXTENSIONS.has(ext);
}

export type FileIconSize = "xs" | "sm" | "md" | "lg" | "xl";

// The library icon (.xs-ic) at the file list's sizes; the size is the icon's own box.
const ICON_SIZE_PX: Record<FileIconSize, number> = { xs: 16, sm: 20, md: 24, lg: 40, xl: 56 };
const sizeStyle = (size: FileIconSize) => ({ width: ICON_SIZE_PX[size], height: ICON_SIZE_PX[size] });

/**
 * What kind of file it is, for its colour (.xs-ftype-<kind>): one table for the Files list, the file
 * picker and the mail attachment chips. The type (MIME) wins when it says something; the extension
 * otherwise. Plain text (txt, md, csv, tsv, logs, code and config) is "text"; presentations are
 * "slides"; word-processor documents are "doc".
 */
export type FileKind = "image" | "video" | "audio" | "pdf" | "sheet" | "slides" | "doc" | "text" | "archive" | "other";

// In order: the first that matches wins (a presentation's or sheet's OOXML type also says "xml").
const KIND_BY_MIME: ReadonlyArray<readonly [RegExp, FileKind]> = [
  [/^image\//, "image"],
  [/^video\//, "video"],
  [/^audio\//, "audio"],
  [/pdf/, "pdf"],
  [/presentation|powerpoint|keynote/, "slides"],
  [/spreadsheet|excel|numbers/, "sheet"],
  [/zip|compress|x-tar|rar|7z|bzip|xz|zstd/, "archive"],
  [/word|opendocument|rtf/, "doc"],
  // calendar invites and contact cards travel as text/* but are not text to read: the neutral colour
  [/^text\/(?:calendar|x-vcalendar|vcard|x-vcard|directory)\b/, "other"],
  [/^text\/|json|xml|yaml|csv|javascript|x-sh/, "text"],
];

const KIND_BY_EXT = new Map<string, FileKind>([
  ...[...IMAGE_EXTENSIONS, ...VECTOR_EXTENSIONS, "heic"].map((e) => [e, "image"] as const),
  ...[...VIDEO_EXTENSIONS, "wmv"].map((e) => [e, "video"] as const),
  ...[...AUDIO_EXTENSIONS].map((e) => [e, "audio"] as const),
  ...[...PDF_EXTENSIONS].map((e) => [e, "pdf"] as const),
  ...[...SPREADSHEET_EXTENSIONS].map((e) => [e, "sheet"] as const),
  ...[...PRESENTATION_EXTENSIONS].map((e) => [e, "slides"] as const),
  ...[...WORD_DOCUMENT_EXTENSIONS].map((e) => [e, "doc"] as const),
  ...[...TEXT_EXTENSIONS].map((e) => [e, "text"] as const),
  ...[...ARCHIVE_EXTENSIONS].map((e) => [e, "archive"] as const),
]);

export function fileKind(name?: string | null, type?: string | null): FileKind {
  const mime = (type || "").toLowerCase();
  if (mime && mime !== "application/octet-stream") {
    const hit = KIND_BY_MIME.find(([pattern]) => pattern.test(mime));
    if (hit) return hit[1];
  }
  const base = (name || "").toLowerCase();
  const dot = base.lastIndexOf(".");
  const ext = dot > 0 ? base.slice(dot + 1) : "";
  return KIND_BY_EXT.get(ext) ?? (isTextFile(base) ? "text" : "other");
}

// Each class written out whole: the plugin kit's stylesheet is built from the class names it finds here
// (scripts/build-plugin-kit-library-css.mjs).
const KIND_CLASS: Record<FileKind, string> = {
  image: "xs-ftype-image",
  video: "xs-ftype-video",
  audio: "xs-ftype-audio",
  pdf: "xs-ftype-pdf",
  sheet: "xs-ftype-sheet",
  slides: "xs-ftype-slides",
  doc: "xs-ftype-doc",
  text: "xs-ftype-text",
  archive: "xs-ftype-archive",
  other: "xs-ftype-other",
};

/** The library class that colours a kind's icon (styles/reader.css). */
export function fileKindClass(kind: FileKind): string {
  return KIND_CLASS[kind];
}

// The type's own glyph; its colour is its kind's.
function fileIconFor(name: string): [typeof File, string] {
  const color = fileKindClass(fileKind(name));
  if (isVectorFile(name)) return [PenTool, color];
  if (is3DFile(name)) return [Box, color];
  if (isImageFile(name)) return [ImageIcon, color];
  if (isAudioFile(name)) return [FileAudio, color];
  if (isVideoFile(name)) return [FileVideo, color];
  if (isArchiveFile(name)) return [FileArchive, color];
  if (isExecutableFile(name)) return [TerminalIcon, color];
  if (isSpreadsheetFile(name)) return [FileSpreadsheet, color];
  if (isPresentationFile(name)) return [Presentation, color];
  if (isWordDocumentFile(name)) return [FileText, color];
  if (isFontFile(name)) return [TypeIcon, color];
  if (isDatabaseFile(name)) return [Database, color];
  if (isPdfFile(name)) return [FileText, color];
  if (isTextFile(name)) return [FileCode, color];
  return [File, color];
}

/** The icon for a file name; `colored: false` draws every type in the muted text colour. */
export function getFileIconByName(name: string, size: FileIconSize, colored = true) {
  const [Icon, color] = fileIconFor(name);
  return <Icon className={`xs-ic ${colored ? color : "xs-ftype-other"}`} style={sizeStyle(size)} aria-hidden="true" />;
}

/**
 * A symlink's icon, whatever its name suggests: it has no content to open
 * (Stalwart 1.0).
 */
export function getSymlinkIcon(size: FileIconSize, label: string) {
  return (
    <Link className="xs-ic" data-tone="muted" style={sizeStyle(size)} aria-label={label}>
      <title>{label}</title>
    </Link>
  );
}

export function getFolderIcon(size: FileIconSize, colored = true) {
  return <Folder className="xs-ic" data-tone={colored ? "primary" : "muted"} style={sizeStyle(size)} aria-hidden="true" />;
}
