import type { LanguageFn } from 'highlight.js'

export interface Language {
  load: () => Promise<{ default: LanguageFn }>
  /** Other names for it, separated by spaces. */
  aliases?: string
  /** Languages that can appear inside it, separated by spaces. */
  inside?: string
}

/**
 * The languages that get colors. The names are written here, so that nothing of a language runs
 * before a document uses it. A test compares them with the library.
 */
export const languages: Record<string, Language> = {
  bash: { load: () => import('highlight.js/lib/languages/bash'), aliases: 'sh zsh' },
  c: { load: () => import('highlight.js/lib/languages/c'), aliases: 'h' },
  clojure: { load: () => import('highlight.js/lib/languages/clojure'), aliases: 'clj edn' },
  cmake: { load: () => import('highlight.js/lib/languages/cmake'), aliases: 'cmake.in' },
  cpp: {
    load: () => import('highlight.js/lib/languages/cpp'),
    aliases: 'cc c++ h++ hpp hh hxx cxx',
  },
  csharp: { load: () => import('highlight.js/lib/languages/csharp'), aliases: 'cs c#' },
  css: { load: () => import('highlight.js/lib/languages/css') },
  dart: { load: () => import('highlight.js/lib/languages/dart'), inside: 'markdown' },
  diff: { load: () => import('highlight.js/lib/languages/diff'), aliases: 'patch' },
  dockerfile: {
    load: () => import('highlight.js/lib/languages/dockerfile'),
    aliases: 'docker',
    inside: 'bash',
  },
  elixir: { load: () => import('highlight.js/lib/languages/elixir'), aliases: 'ex exs' },
  erlang: { load: () => import('highlight.js/lib/languages/erlang'), aliases: 'erl' },
  go: { load: () => import('highlight.js/lib/languages/go'), aliases: 'golang' },
  graphql: { load: () => import('highlight.js/lib/languages/graphql'), aliases: 'gql' },
  groovy: { load: () => import('highlight.js/lib/languages/groovy') },
  haskell: { load: () => import('highlight.js/lib/languages/haskell'), aliases: 'hs' },
  http: { load: () => import('highlight.js/lib/languages/http'), aliases: 'https' },
  ini: { load: () => import('highlight.js/lib/languages/ini'), aliases: 'toml' },
  java: { load: () => import('highlight.js/lib/languages/java'), aliases: 'jsp' },
  javascript: {
    load: () => import('highlight.js/lib/languages/javascript'),
    aliases: 'js jsx mjs cjs',
    inside: 'xml css graphql',
  },
  json: { load: () => import('highlight.js/lib/languages/json'), aliases: 'jsonc json5' },
  julia: { load: () => import('highlight.js/lib/languages/julia') },
  kotlin: { load: () => import('highlight.js/lib/languages/kotlin'), aliases: 'kt kts ktm ktx' },
  latex: { load: () => import('highlight.js/lib/languages/latex'), aliases: 'tex' },
  less: { load: () => import('highlight.js/lib/languages/less') },
  lua: { load: () => import('highlight.js/lib/languages/lua'), aliases: 'pluto' },
  makefile: { load: () => import('highlight.js/lib/languages/makefile'), aliases: 'mk mak make' },
  markdown: {
    load: () => import('highlight.js/lib/languages/markdown'),
    aliases: 'md mkdown mkd',
    inside: 'xml',
  },
  nginx: { load: () => import('highlight.js/lib/languages/nginx'), aliases: 'nginxconf' },
  nix: {
    load: () => import('highlight.js/lib/languages/nix'),
    aliases: 'nixos',
    inside: 'markdown',
  },
  objectivec: {
    load: () => import('highlight.js/lib/languages/objectivec'),
    aliases: 'mm objc obj-c obj-c++ objective-c++',
  },
  perl: { load: () => import('highlight.js/lib/languages/perl'), aliases: 'pl pm' },
  php: { load: () => import('highlight.js/lib/languages/php') },
  'php-template': {
    load: () => import('highlight.js/lib/languages/php-template'),
    inside: 'xml php',
  },
  plaintext: { load: () => import('highlight.js/lib/languages/plaintext'), aliases: 'text txt' },
  powershell: {
    load: () => import('highlight.js/lib/languages/powershell'),
    aliases: 'pwsh ps ps1',
  },
  properties: { load: () => import('highlight.js/lib/languages/properties') },
  protobuf: { load: () => import('highlight.js/lib/languages/protobuf'), aliases: 'proto' },
  python: { load: () => import('highlight.js/lib/languages/python'), aliases: 'py gyp ipython' },
  'python-repl': {
    load: () => import('highlight.js/lib/languages/python-repl'),
    aliases: 'pycon',
    inside: 'python',
  },
  r: { load: () => import('highlight.js/lib/languages/r') },
  ruby: {
    load: () => import('highlight.js/lib/languages/ruby'),
    aliases: 'rb gemspec podspec thor irb',
  },
  rust: { load: () => import('highlight.js/lib/languages/rust'), aliases: 'rs' },
  scala: { load: () => import('highlight.js/lib/languages/scala') },
  scss: { load: () => import('highlight.js/lib/languages/scss') },
  shell: {
    load: () => import('highlight.js/lib/languages/shell'),
    aliases: 'console shellsession',
    inside: 'bash',
  },
  sql: { load: () => import('highlight.js/lib/languages/sql') },
  swift: { load: () => import('highlight.js/lib/languages/swift') },
  typescript: {
    load: () => import('highlight.js/lib/languages/typescript'),
    aliases: 'ts tsx mts cts',
    inside: 'xml css graphql',
  },
  vbnet: { load: () => import('highlight.js/lib/languages/vbnet'), aliases: 'vb' },
  wasm: { load: () => import('highlight.js/lib/languages/wasm') },
  xml: {
    load: () => import('highlight.js/lib/languages/xml'),
    aliases: 'html xhtml rss atom xjb xsd xsl plist wsf svg',
    inside: 'css javascript',
  },
  yaml: { load: () => import('highlight.js/lib/languages/yaml'), aliases: 'yml', inside: 'ruby' },
}
