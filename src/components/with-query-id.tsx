"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";

type Page = (props: { id: string }) => React.ReactNode;

/** For pages about one record: the id comes from `?id=` because the site is built ahead of time. */
export function withQueryId(Inner: Page) {
  function FromUrl() {
    const id = useSearchParams().get("id") ?? "";
    return <Inner key={id} id={id} />;
  }
  return function QueryIdPage() {
    return (
      <Suspense>
        <FromUrl />
      </Suspense>
    );
  };
}
