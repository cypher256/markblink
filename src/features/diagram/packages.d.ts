declare module '@plantuml/core' {
  /** Calls one of the two functions, once. */
  export function renderToString(
    lines: string[],
    done: (svg: string) => void,
    failed: (error: string) => void,
    options?: { dark?: boolean },
  ): void
}

/** Graphviz, which is only there as a global. PlantUML needs it to arrange most of its diagrams. */
declare module '@plantuml/core/viz-global.js' {}
declare var Viz: {
  instance(): Promise<{ renderString(source: string, options: object): string }>
}
