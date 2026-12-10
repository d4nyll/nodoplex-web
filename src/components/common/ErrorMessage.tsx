import { CircleAlert } from 'lucide-react';
import { describeError } from '../../api/client';
import styles from './ErrorMessage.module.css';

interface ErrorMessageProps {
  error: unknown;
  // A line to show after the message
  note?: string;
  className?: string;
}

// Shows an error as a heading, its refusal code, and its message
export function ErrorMessage({ error, note, className = '' }: ErrorMessageProps) {
  const { heading, message, code } = describeError(error);
  return (
    <div className={`${styles.box} ${className}`} role="alert">
      <div className={styles.heading}>
        <CircleAlert size={14} className={styles.icon} />
        <strong>{heading}</strong>
        {code && <code className={styles.code}>{code}</code>}
      </div>
      <div className={styles.message}>{message}</div>
      {note && <div className={styles.message}>{note}</div>}
    </div>
  );
}
