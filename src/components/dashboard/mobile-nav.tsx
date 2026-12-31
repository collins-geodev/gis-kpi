"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Menu, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NavList } from "./sidebar";

/** The page menu on phones, where the sidebar is hidden. */
export function MobileNav() {
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!open) return;
    const dialog = panel.current;
    dialog?.showModal();
    // Turning the phone can bring the sidebar back, and then the menu is not needed.
    const wide = window.matchMedia("(min-width: 768px)");
    const close = () => setOpen(false);
    wide.addEventListener("change", close);
    return () => {
      wide.removeEventListener("change", close);
      dialog?.close();
    };
  }, [open]);

  return (
    <>
      <Button
        variant="outline"
        size="icon"
        className="shrink-0 md:hidden"
        aria-label="Open the page menu"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <Menu className="h-5 w-5" />
      </Button>
      {open &&
        createPortal(
          <dialog
            ref={panel}
            aria-label="Page menu"
            className="fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-72 max-w-[85vw] border-r border-border bg-card p-0 text-foreground backdrop:bg-black/60"
            onClose={() => setOpen(false)}
            onClick={(event) => {
              if (event.target === event.currentTarget) setOpen(false);
            }}
          >
            <div className="flex h-full flex-col">
              <div className="flex items-center justify-between px-5 py-4">
                <p className="font-display text-sm font-bold">GIS Team KPI</p>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Close the page menu"
                  onClick={() => setOpen(false)}
                >
                  <X className="h-5 w-5" />
                </Button>
              </div>
              <NavList onNavigate={() => setOpen(false)} />
            </div>
          </dialog>,
          document.body,
        )}
    </>
  );
}
