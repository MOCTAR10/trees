import React, { useEffect, useState } from "react";

import { InboxItem, InboxQueueKey } from "../../api/client";
import DecisionScreen, { prefetchDetail } from "./DecisionScreen";

type Ref = { type: InboxQueueKey; id: number };
const same = (a: Ref, b: Ref) => a.type === b.type && a.id === b.id;

interface Props {
  start: Ref;
  /** Files of the list it was opened from, in the order shown. Empty: one file alone. */
  queue: InboxItem[];
  onBack: () => void;
  /** A result was recorded for this file. */
  onDecided: (file: Ref) => void;
  now?: Date;
}

/** Files decided one after the other: a recorded result opens the next one, the last one goes back to the list. */
export default function DecisionFlow({ start, queue: opened, onBack, onDecided, now }: Props) {
  const [file, setFile] = useState<Ref>(start);
  const [queue, setQueue] = useState(opened);
  const [last, setLast] = useState<{ outcome: string; label: string } | null>(null);
  const at = queue.findIndex((q) => same(q, file));
  const next: Ref | undefined = at >= 0 ? queue[at + 1] : undefined;
  const nextType = next?.type;
  const nextId = next?.id;

  useEffect(() => {
    if (nextType && nextId != null) prefetchDetail(nextType, nextId);
  }, [nextType, nextId]);

  const go = (to: Ref) => {
    setLast(null);
    setFile(to);
  };
  const decided = (outcome: string, label: string) => {
    onDecided({ type: file.type, id: file.id });
    const rest = queue.filter((q) => !same(q, file));
    const following = at >= 0 ? rest[at] : rest[0];
    if (!following) {
      onBack();
      return;
    }
    setQueue(rest);
    setLast({ outcome, label });
    setFile(following);
  };

  return (
    <DecisionScreen
      key={`${file.type}-${file.id}`}
      type={file.type}
      id={file.id}
      preview={at >= 0 ? queue[at] : undefined}
      place={
        at >= 0 && queue.length > 1
          ? { at, total: queue.length, onPrev: at > 0 ? () => go(queue[at - 1]) : undefined, onNext: next ? () => go(next) : undefined }
          : undefined
      }
      last={last}
      onOpenItem={(type, id) => go({ type, id })}
      onBack={onBack}
      onDecided={decided}
      now={now}
    />
  );
}
