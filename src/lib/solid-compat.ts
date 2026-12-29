/**
 * SolidJS 2.0 兼容辅助函数（供平滑迁移旧版 splitProps / mergeProps / onMount / produce / 路径式 createStore）
 */
import { createEffect, createStore as solidCreateStore, merge, omit, type Store } from "solid-js";

export function onMount(fn: () => void): void {
  createEffect(
    () => undefined,
    () => {
      fn();
    }
  );
}

export function mergeProps<T extends object, U extends object>(a: T, b: U): T & U;
export function mergeProps<T extends object[]>(...sources: T): any;
export function mergeProps(...sources: any[]): any {
  return (merge as (...args: any[]) => any)(...sources);
}

type RestProps<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export function splitProps<T extends Record<string, any>, K extends readonly (keyof T)[]>(
  props: T,
  keys: K
): [Pick<T, K[number]>, RestProps<T, K[number]>];
export function splitProps<
  T extends Record<string, any>,
  K1 extends readonly (keyof T)[],
  K2 extends readonly (keyof T)[],
>(
  props: T,
  k1: K1,
  k2: K2
): [Pick<T, K1[number]>, Pick<T, K2[number]>, Omit<T, K1[number] | K2[number]>];
export function splitProps(
  props: Record<string, any>,
  ...keyLists: readonly (readonly string[])[]
): any {
  const result: Record<string, any>[] = [];
  const allOmitted: string[] = [];

  for (const keys of keyLists) {
    const slice: Record<string, any> = {};
    for (const key of keys) {
      allOmitted.push(key);
      Object.defineProperty(slice, key, {
        enumerable: true,
        configurable: true,
        get: () => props[key],
      });
    }
    result.push(slice);
  }

  result.push((omit as any)(props, ...allOmitted));
  return result;
}

/** Solid 2 的 createStore 原生支持 draft 变更，produce 仅需透传回调 */
export function produce<T>(fn: (draft: T) => void): (draft: T) => void {
  return fn;
}

/** 将 Solid 1 路径式 setState 调用应用到 Solid 2 draft 上 */
function applyPathUpdate(target: any, args: any[]): any {
  if (args.length === 1) {
    const val = args[0];
    if (typeof val === "function") {
      const res = val(target);
      return res !== undefined ? res : target;
    }
    if (val && typeof val === "object" && !Array.isArray(val) && target && typeof target === "object") {
      Object.assign(target, val);
      return target;
    }
    return val;
  }

  const [head, ...rest] = args;

  if (typeof head === "function" && Array.isArray(target)) {
    for (let i = 0; i < target.length; i++) {
      if (head(target[i], i)) {
        const updated = applyPathUpdate(target[i], rest);
        if (updated !== target[i]) target[i] = updated;
      }
    }
    return target;
  }

  if (Array.isArray(head)) {
    for (const key of head) {
      const updated = applyPathUpdate(target[key], rest);
      if (updated !== target[key]) target[key] = updated;
    }
    return target;
  }

  if (rest.length === 1) {
    const val = rest[0];
    if (typeof val === "function") {
      const res = val(target[head]);
      if (res !== undefined) target[head] = res;
    } else {
      target[head] = val;
    }
    return target;
  }

  if (target[head] !== undefined) {
    const updated = applyPathUpdate(target[head], rest);
    if (updated !== target[head]) target[head] = updated;
  }
  return target;
}

/**
 * 基于 Solid 2 原生 createStore 的兼容包装：同时支持 Solid 2 draft 回调和 Solid 1 路径式 setState
 */
export function createCompatStore<T extends object>(
  initialValue: T extends Function ? never : T
): [Store<T>, (...args: any[]) => void] {
  const [store, setSolidStore] = solidCreateStore<T>(initialValue);
  const compatSet = (...args: any[]) => {
    if (args.length === 0) return;
    if (args.length === 1 && typeof args[0] === "function") {
      setSolidStore(args[0]);
      return;
    }
    setSolidStore((draft: any) => {
      const res = applyPathUpdate(draft, args);
      if (res !== draft) return res;
    });
  };
  return [store, compatSet];
}
