'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { useStore } from 'zustand';
import { useShallow } from 'zustand/react/shallow';
import type { EditorEnv } from './env';
import type { Editor, EditorActions, EditorState } from './store';

interface Value {
  editor: Editor;
  env: EditorEnv;
}

const Ctx = createContext<Value | null>(null);

export function EditorProvider({ editor, env, children }: Value & { children: ReactNode }) {
  return <Ctx.Provider value={{ editor, env }}>{children}</Ctx.Provider>;
}

function useValue(): Value {
  const v = useContext(Ctx);
  if (!v) throw new Error('useEditor needs an EditorProvider');
  return v;
}

/** The store itself, for event handlers: useEditorApi().getState().undo(). */
export const useEditorApi = () => useValue().editor;
export const useEditorEnv = () => useValue().env;

/** Subscribes to a slice of the editor. Arrays and objects are compared shallowly. */
export function useEditor<T>(selector: (s: EditorState & EditorActions) => T): T {
  return useStore(useValue().editor, useShallow(selector));
}
