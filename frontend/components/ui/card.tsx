import type { HTMLAttributes } from "react";

export function Card(props: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...props}
      className={`rounded-2xl border border-slate-200 bg-white p-2.5 shadow-sm ${props.className ?? ""}`}
    />
  );
}
