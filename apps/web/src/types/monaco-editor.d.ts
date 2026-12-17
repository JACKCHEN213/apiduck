// monaco-editor 还未安装，先给一个最小声明让 TS 不报错。
// 安装完成后可删除此文件，类型会自动来自 monaco-editor 包。
declare module 'monaco-editor' {
  export namespace editor {
    export interface IStandaloneCodeEditor {
      getValue(): string
      setValue(value: string): void
      updateOptions(options: Record<string, unknown>): void
      dispose(): void
      onDidChangeModelContent(cb: () => void): { dispose(): void }
      onDidBlurEditorText(cb: () => void): { dispose(): void }
    }
    export function create(
      el: HTMLElement,
      options: Record<string, unknown>,
    ): IStandaloneCodeEditor
  }
  export namespace languages {
    export namespace json {
      const jsonDefaults: {
        setDiagnosticsOptions(options: Record<string, unknown>): void
      }
    }
  }
}

// 精简入口（不含全部语言包）的类型转发，运行时由 package exports 映射到 esm/vs/editor/editor.api.js
declare module 'monaco-editor/editor/editor.api' {
  export * from 'monaco-editor'
}
