import React, { useEffect, useState } from "react";
import { X, Phone } from "lucide-react";

export function ElevenLabsAgent() {
  // The widget is 1.7 MB of script (about 510 KB compressed), so it is only
  // fetched for visitors who ask for it. Everyone else just gets the button.
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    if (dismissed) return;

    const script = document.createElement("script");
    script.src = "https://unpkg.com/@elevenlabs/convai-widget-embed";
    script.async = true;
    document.body.appendChild(script);

    return () => script.remove();
  }, [dismissed]);

  if (dismissed) {
    return (
      <button
        type="button"
        onClick={() => setDismissed(false)}
        aria-label="Talk to AI"
        className="liquid-glass liquid-rim fixed right-4 bottom-[calc(max(1rem,env(safe-area-inset-bottom))+76px)] z-[10000] flex h-12 min-w-12 cursor-pointer items-center justify-center gap-2 rounded-full border-0 p-0 text-foreground sm:right-5 sm:bottom-5 lg:px-4"
      >
        <Phone size={20} />
        <span
          aria-hidden="true"
          className="hidden text-sm font-medium lg:inline"
        >
          Wanna call?
        </span>
      </button>
    );
  }

  return (
    <>
      <elevenlabs-convai
        agent-id="agent_5701kh7y1pasfv5tee9yfnx2z0gf"
        action-text="Wanna call?"
        start-call-text="Start talking"
      />

      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Close AI agent"
        className="fixed right-2 bottom-[68px] z-[10000] flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-border bg-background p-0 text-foreground shadow-[0_2px_8px_rgba(0,0,0,0.15)]"
      >
        <X size={14} />
      </button>
    </>
  );
}
