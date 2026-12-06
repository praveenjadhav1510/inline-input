# Installed by the "Inline Input" VS Code extension. Delete this file to undo.
def _install_inline_input():
    import builtins, json, queue, secrets, socket, sys, threading
    from IPython import get_ipython
    from IPython.display import display

    shell = get_ipython()
    if shell is None or not hasattr(shell, "kernel"):
        return
    kernel = shell.kernel
    MIME = "application/vnd.inline-input+json"

    def serve(conn, token, answers):
        # One short-lived thread per connection, so a silent or broken
        # connection can never block the real answer.
        with conn:
            try:
                conn.settimeout(1)
                data = b""
                while not data.endswith(b"\n") and len(data) < 2_000_000:
                    chunk = conn.recv(65536)
                    if not chunk:
                        break
                    data += chunk
                msg = json.loads(data)
                if not secrets.compare_digest(str(msg["token"]), token):
                    return
                answers.put(str(msg["value"]))
            except (OSError, ValueError, KeyError, TypeError):
                return
            try:
                conn.sendall(b"ok")  # best effort: a lost ack must not lose the answer
            except OSError:
                pass

    def inline_input(prompt=""):
        # Outside a VS Code notebook, behave exactly like the normal input()
        if "__vsc_ipynb_file__" not in shell.user_ns:
            return type(kernel).raw_input(kernel, prompt)
        prompt = str(prompt)
        token = secrets.token_hex(16)
        answers = queue.Queue()
        stop = threading.Event()
        server = socket.socket()
        server.bind(("127.0.0.1", 0))
        server.listen(16)
        server.settimeout(0.2)
        box = {"prompt": prompt, "port": server.getsockname()[1], "token": token}

        def accept_loop():
            while not stop.is_set():
                try:
                    conn, _ = server.accept()
                except socket.timeout:
                    continue
                except OSError:
                    return
                threading.Thread(target=serve, args=(conn, token, answers), daemon=True).start()

        threading.Thread(target=accept_loop, daemon=True).start()
        sys.stdout.flush()
        sys.stderr.flush()
        shown = display({MIME: box, "text/plain": prompt}, raw=True, display_id=True)
        value = None
        try:
            while value is None:
                try:
                    value = answers.get(timeout=0.2)  # short, so Interrupt still works
                except queue.Empty:
                    continue
        finally:
            stop.set()
            server.close()
            done = {"prompt": prompt, "value": value, "done": True}
            shown.update({MIME: done, "text/plain": prompt + (value or "")}, raw=True)
        return value

    # ipykernel resets builtins.input before every cell, so wrap that reset
    original_forward = kernel._forward_input

    def forward_input(*args, **kwargs):
        original_forward(*args, **kwargs)
        builtins.input = inline_input

    kernel._forward_input = forward_input
    builtins.input = inline_input


_install_inline_input()
del _install_inline_input
