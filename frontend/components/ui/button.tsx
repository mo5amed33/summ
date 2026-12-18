import type { ButtonHTMLAttributes } from "react";

export function Button(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={`inline-flex min-h-11 items-center justify-center rounded-full bg-violet-700 px-4 py-2 text-[15px] text-center font-bold leading-6 text-white transition hover:bg-violet-800 disabled:opacity-50 ${props.className ?? ""}`}
    />
  );
}
