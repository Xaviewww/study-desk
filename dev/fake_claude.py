"""A pretend Claude Code for dev/t_ai.py: answers like `claude -p --output-format stream-json`, without any network.
It writes what it was given (arguments, folder, whether an API key was passed) to FAKE_CLAUDE_LOG.
In the prompt: SAY_SIGNED_OUT answers like a signed-out Claude Code, SAY_SLOW waits a minute (to test Stop)."""
import json, os, re, sys, time

prompt = sys.stdin.buffer.read().decode('utf-8')
log = os.environ.get('FAKE_CLAUDE_LOG')
if log:
    with open(log, 'a', encoding='utf-8') as f:
        f.write(json.dumps({'argv': sys.argv[1:], 'cwd': os.getcwd(), 'files': os.listdir('.'), 'key': 'ANTHROPIC_API_KEY' in os.environ, 'prompt': prompt, 'pid': os.getpid()}) + '\n')
out = lambda o: (sys.stdout.write(json.dumps(o) + '\n'), sys.stdout.flush())
out({'type': 'system', 'subtype': 'init', 'tools': [], 'mcp_servers': []})

if 'SAY_SIGNED_OUT' in prompt:
    out({'type': 'assistant', 'message': {'content': [{'type': 'text', 'text': 'Not logged in'}]}, 'error': 'authentication_failed'})
    out({'type': 'result', 'subtype': 'success', 'is_error': True, 'result': 'Not logged in', 'stop_reason': 'stop_sequence'})
    sys.exit(1)
if 'SAY_SLOW' in prompt:
    time.sleep(60)

n = int((re.search(r'Exactly (\d+) flashcard', prompt) or [0, 0])[1])
text = re.search(r'\[\[section 1: [^\]]*\]\]\n(.*)', prompt)
quote = ' '.join((text.group(1) if text else 'no course text').split()[:8])
reply = '```json\n' + json.dumps({'flashcards': [{'question': f'Fake question {"abcdefghijklmnopqrstuvwxyz"[k] * 5} {k + 1}?', 'answer': f'Answer {k + 1}', 'topic': 'Fake',
                                                  'source': 'section 1', 'quote': quote} for k in range(n)]}, ensure_ascii=False) + '\n```'
half = len(reply) // 2
for part in (reply[:half], reply[half:]):
    out({'type': 'stream_event', 'event': {'type': 'content_block_delta', 'index': 0, 'delta': {'type': 'text_delta', 'text': part}}})
    time.sleep(0.4)
out({'type': 'assistant', 'message': {'content': [{'type': 'text', 'text': reply}]}})
out({'type': 'result', 'subtype': 'success', 'is_error': False, 'result': reply, 'stop_reason': 'end_turn'})
