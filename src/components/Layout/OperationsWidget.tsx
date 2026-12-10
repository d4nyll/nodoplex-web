import { useState, useSyncExternalStore } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { CircleCheck, CircleX, ChevronDown, ChevronRight, X } from 'lucide-react';
import { ApiError, describeError } from '../../api/client';
import { getOperations, subscribeOperations, type Operation } from '../../api/operations';
import dialogStyles from '../NodeForm/CreateNodeDialog.module.css';
import styles from './OperationsWidget.module.css';

// The heading and the message of a failed operation
function failure(op: Operation) {
  if (op.status === undefined) return describeError(new TypeError(op.responseBody));
  try {
    const body = JSON.parse(op.responseBody) as { code?: string; message?: string };
    if (body.code) return describeError(new ApiError(body.code, body.message ?? ''));
  } catch {
    // The body isn't an Error, so show it as it is
  }
  return describeError(new ApiError(op.errorCode ?? `http_${op.status}`, op.responseBody));
}

const clock = (time: number) => new Date(time).toLocaleTimeString();

function OperationIcon({ op }: { op: Operation }) {
  return op.ok ? (
    <CircleCheck size={14} className={styles.ok} aria-label="Succeeded" />
  ) : (
    <CircleX size={14} className={styles.failed} aria-label="Failed" />
  );
}

function Details({ op }: { op: Operation }) {
  return (
    <div className={styles.details}>
      <div className={styles.detailTitle}>Request</div>
      <pre className={styles.pre}>
        {op.method} {op.url}
        {op.requestBody && `\n\n${op.requestBody}`}
      </pre>
      <div className={styles.detailTitle}>Response</div>
      <pre className={styles.pre}>
        {op.status === undefined ? 'No response' : `HTTP ${op.status}`}
        {op.errorCode && `\nNodoplex-Error-Code: ${op.errorCode}`}
        {op.responseBody && `\n\n${op.responseBody}`}
      </pre>
    </div>
  );
}

// Shows the latest write, or the latest failed request, at the bottom of the
// sidebar. A click opens the recent ones with their requests and responses.
export function OperationsWidget() {
  const operations = useSyncExternalStore(subscribeOperations, getOperations);
  const [open, setOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<string>();
  const latest = operations[0];

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <button className={styles.widget} disabled={!latest} title="Show the recent operations">
          {latest ? (
            <>
              <span className={styles.row}>
                <OperationIcon op={latest} />
                <span className={styles.label}>{latest.label}</span>
                <span className={styles.time}>{clock(latest.time)}</span>
              </span>
              {!latest.ok && <span className={styles.errorLine}>{failure(latest).heading}</span>}
            </>
          ) : (
            <span className={styles.time}>No operations yet</span>
          )}
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className={dialogStyles.overlay} />
        <Dialog.Content className={`${dialogStyles.dialog} ${styles.dialog}`} aria-describedby={undefined}>
          <div className={dialogStyles.header}>
            <Dialog.Title asChild>
              <h2>Recent operations</h2>
            </Dialog.Title>
            <Dialog.Close asChild>
              <button className={dialogStyles.closeBtn}><X size={16} /></button>
            </Dialog.Close>
          </div>
          <ul className={styles.list}>
            {operations.map((op) => {
              const expanded = expandedId === op.id;
              const fail = op.ok ? undefined : failure(op);
              return (
                <li key={op.id} className={styles.item}>
                  <button className={styles.itemHeader} onClick={() => setExpandedId(expanded ? undefined : op.id)}>
                    {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    <OperationIcon op={op} />
                    <span className={styles.label}>{op.label}</span>
                    <span className={styles.time}>
                      {op.status ?? 'no response'} · {op.duration} ms · {clock(op.time)}
                    </span>
                  </button>
                  {fail && (
                    <div className={styles.failure}>
                      <strong>{fail.heading}</strong>
                      {fail.code && <code className={styles.code}>{fail.code}</code>}
                      <div>{fail.message}</div>
                    </div>
                  )}
                  {expanded && <Details op={op} />}
                </li>
              );
            })}
          </ul>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
