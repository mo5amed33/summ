import type { HTMLAttributes } from "react";

export function Card(props: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...props}
      className={`rounded-[20px] border border-slate-200 bg-white p-4 sm:p-5 shadow-sm ${props.className ?? ""}`}
    />
  );
}
