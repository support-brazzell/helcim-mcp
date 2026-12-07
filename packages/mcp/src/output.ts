import { HelcimError, redact } from '@helcim-mcp/core';

/** Converts any error to a safe, redacted MCP error result. */
export function toErrorResult(err: unknown): {
  content: { type: 'text'; text: string }[];
  isError: true;
} {
  if (err instanceof HelcimError) {
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({
            error: redact(err.name),
            code: err.code,
            status: err.status,
            messages: err.messages.map(redact),
          }),
        },
      ],
      isError: true,
    };
  }
  if (err instanceof Error) {
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify({ error: redact(err.name), message: redact(err.message) }),
        },
      ],
      isError: true,
    };
  }
  return {
    content: [{ type: 'text', text: JSON.stringify({ error: 'Unknown error' }) }],
    isError: true,
  };
}
