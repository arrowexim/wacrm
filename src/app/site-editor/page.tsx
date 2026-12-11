"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ThemeEditor } from "@/components/site/editor/editor";

function Inner() {
  const id = useSearchParams().get("theme");
  return <ThemeEditor themeId={id && /^t_[a-z0-9]{1,16}$/.test(id) ? id : null} />;
}

export default function SiteEditorPage() {
  return (
    <Suspense>
      <Inner />
    </Suspense>
  );
}
