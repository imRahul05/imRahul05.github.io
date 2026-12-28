import React from "react";
import { X } from "lucide-react";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

interface VideoDialogProps {
  name: string;
  src: string;
  poster?: string;
  label?: string;
  /** Square video: size the dialog to the video, not the screen */
  square?: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Fullscreen project video. Mounted (and downloaded) only while it is open. */
const VideoDialog: React.FC<VideoDialogProps> = ({
  name,
  src,
  poster,
  label,
  square,
  onOpenChange,
}) => (
  <Dialog open onOpenChange={onOpenChange}>
    <DialogContent
      showCloseButton={false}
      className={cn(
        "fixed top-1/2 left-1/2 z-[1000] max-h-[90vh] w-[90vw] max-w-5xl -translate-x-1/2 -translate-y-1/2 gap-0 border-0 bg-transparent p-0 shadow-none ring-0 outline-none sm:max-w-5xl",
        square && "max-w-[min(90vw,80vh)] sm:max-w-[min(90vw,80vh)]",
      )}
    >
      <DialogHeader className="sr-only">
        <DialogTitle>{name} video player</DialogTitle>
      </DialogHeader>
      <DialogClose
        className="absolute -top-10 right-0 z-10 flex cursor-pointer items-center justify-center border-0 bg-transparent p-2 text-white outline-none transition-opacity duration-200 hover:opacity-70"
        aria-label="Close video"
      >
        <X size={24} />
      </DialogClose>
      <video
        src={src}
        poster={poster}
        aria-label={label ?? `${name} video`}
        controls
        autoPlay
        playsInline
        className="max-h-[85vh] w-full rounded-lg bg-black"
      >
        Your browser does not support the video tag.
      </video>
    </DialogContent>
  </Dialog>
);

export default VideoDialog;
