import { useEffect, useEffectEvent } from "react";

/** Calls `onFile` with a file dropped anywhere on the page. */
export const useFileDrop = (onFile: (file: File) => void) => {
  const handleFile = useEffectEvent(onFile);

  useEffect(() => {
    const onDragOver = (event: DragEvent) => {
      // Without this the browser opens the dropped file instead.
      if (event.dataTransfer?.types.includes("Files")) {
        event.preventDefault();
      }
    };
    const onDrop = (event: DragEvent) => {
      const file = event.dataTransfer?.files[0];
      if (file) {
        event.preventDefault();
        handleFile(file);
      }
    };
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("drop", onDrop);
    };
  }, []);
};
