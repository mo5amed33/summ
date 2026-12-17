import type { HTMLAttributes } from "react";

export function Card(props: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...props}
      className={`rounded-3xl border border-slate-200 bg-white p-6 shadow-sm ${props.className ?? ""}`}
    />
  );
}
