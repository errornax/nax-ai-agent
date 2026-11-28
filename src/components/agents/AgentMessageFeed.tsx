import { EmptyState } from "@/components/ui/EmptyState";
import { StatusBadge } from "@/components/ui/StatusBadge";

interface MessageRow {
  id: string;
  sender: string;
  senderRole: string;
  recipient: string;
  kind: string;
  body: string;
  orderReference: string | null;
  createdAt: string;
}

/**
 * The agent message log.
 *
 * This is the real conversation log. Every message here was actually sent by
 * an agent, and every message is timestamped. An empty log is shown as an
 * empty log — it is never filled with simulated chatter.
 */
export function AgentMessageFeed({ messages }: { messages: MessageRow[] }) {
  if (messages.length === 0) {
    return (
      <section className="nx-panel">
        <EmptyState
          title="No messages yet"
          description="The agents' conversations will appear here. Nothing is shown until it has actually been sent."
        />
      </section>
    );
  }

  return (
    <section className="nx-panel overflow-hidden">
      <div className="border-b border-[var(--nx-border)] px-4 py-3">
        <h2 className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
          Agent messages
        </h2>
        <p className="mt-0.5 text-[0.6875rem] text-[var(--nx-text-subtle)]">
          The complete record. Every message was actually sent by the named agent.
        </p>
      </div>

      <ul className="divide-y divide-[var(--nx-border-subtle)]">
        {messages.map((message) => (
          <li key={message.id} className="px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[0.8125rem] font-semibold text-[var(--nx-text)]">
                {message.sender}
              </span>
              <span className="text-[0.6875rem] text-[var(--nx-text-subtle)]">
                → {message.recipient}
              </span>
              <StatusBadge tone="neutral">{message.kind}</StatusBadge>
              {message.orderReference && (
                <span className="font-mono text-[0.6875rem] text-[var(--nx-text-subtle)]">
                  {message.orderReference}
                </span>
              )}
              <span className="ms-auto text-[0.625rem] tabular-nums text-[var(--nx-text-subtle)]">
                {new Date(message.createdAt).toLocaleString()}
              </span>
            </div>
            <p className="mt-1.5 whitespace-pre-wrap text-[0.8125rem] leading-relaxed text-[var(--nx-text-secondary)]">
              {message.body}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
