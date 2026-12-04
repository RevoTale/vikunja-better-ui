import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $getNodeByKey, $getState, $setState, createState, DecoratorNode } from "lexical";
import { type ReactNode, useContext, useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DraftImagesContext } from "@/features/tasks/description-images";

const fileKey = createState("fileKey", { parse: (v) => (typeof v === "string" ? v : "") });

const alternativeText = createState("alt", { parse: (v) => (typeof v === "string" ? v : "") });

export class DraftImageNode extends DecoratorNode<ReactNode> {
  override $config() {
    return this.config("draft-description-image", {
      extends: DecoratorNode,
      stateConfigs: [fileKey, alternativeText],
    });
  }
  setFileKey(key: string) {
    return $setState(this, fileKey, key);
  }
  override createDOM() {
    return document.createElement("div");
  }
  override updateDOM() {
    return false;
  }
  override isInline() {
    return false;
  }
  override exportDOM() {
    const element = document.createElement("span");
    element.setAttribute("data-type", $getState(this, fileKey));
    element.textContent = $getState(this, alternativeText);
    return { element };
  }
  override decorate() {
    return (
      <DraftImagePreview
        alt={$getState(this, alternativeText)}
        id={$getState(this, fileKey)}
        nodeKey={this.getKey()}
      />
    );
  }
}

function DraftImagePreview({ id, nodeKey, alt }: { id: string; nodeKey: string; alt: string }) {
  const file = useContext(DraftImagesContext)?.get(id)?.file;
  const [editor] = useLexicalComposerContext();
  const inputId = useId();
  const [preview, setPreview] = useState("");
  useEffect(() => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setPreview(typeof reader.result === "string" ? reader.result : "");
    reader.readAsDataURL(file);
    return () => reader.abort();
  }, [file]);
  return (
    <figure contentEditable={false}>
      {preview && (
        <img
          src={preview}
          alt={alt || file?.name || "Selected image"}
          className="max-h-48 max-w-full"
        />
      )}
      <figcaption>{file?.name} · Uploads when you create the task</figcaption>
      <label htmlFor={inputId}>
        Image alternative text
        <Input
          id={inputId}
          value={alt}
          onChange={(event) => {
            const value = event.currentTarget.value;
            editor.update(() => {
              const node = $getNodeByKey(nodeKey);
              if (node instanceof DraftImageNode) $setState(node, alternativeText, value);
            });
          }}
        />
      </label>
      <Button
        type="button"
        variant="ghost"
        onClick={() => editor.update(() => $getNodeByKey(nodeKey)?.remove())}
      >
        Remove image
      </Button>
    </figure>
  );
}
