import React from "react";
import { bidiRuns, contentDirection } from "../core/textDirection";

export default function BidiText({ text = "" }) {
  if (!/\p{Script=Arabic}/u.test(text)) return text;
  if (
    ![...text].some(
      (c) => /\p{Letter}/u.test(c) && contentDirection(c) === "ltr",
    )
  )
    return (
      <bdi dir="rtl" className="arabic-script">
        {text}
      </bdi>
    );
  let from = 0;
  const children = [];
  for (const run of bidiRuns(text)) {
    children.push(text.slice(from, run.start));
    const value = text.slice(run.start, run.end);
    children.push(
      run.dir ? (
        <bdi
          key={run.start}
          dir={run.dir}
          className={run.dir === "rtl" ? "arabic-script" : undefined}
        >
          {value}
        </bdi>
      ) : (
        value
      ),
    );
    from = run.end;
  }
  children.push(text.slice(from));
  return <>{children}</>;
}
