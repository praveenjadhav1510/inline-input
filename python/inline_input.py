# Installed by the "Inline Input" VS Code extension. Delete this file to undo.
def _install_inline_input():
    import builtins, json, secrets, socket, sys
    from IPython import get_ipython
    from IPython.display import display

    shell = get_ipython()
    if shell is None or not hasattr(shell, "kernel"):
        return
    kernel = shell.kernel
    MIME = "application/vnd.inline-input+json"

    def read_reply(conn, token):
        conn.settimeout(2)
        data = b""
        try:
            while not data.endswith(b"\n") and len(data) < 1_000_000:
                chunk = conn.recv(4096)
                if not chunk:
                    break
                data += chunk
            msg = json.loads(data)
            if secrets.compare_digest(str(msg["token"]), token):
                conn.sendall(b"ok")
                return str(msg["value"])
        except (OSError, ValueError, KeyError, TypeError):
            pass
        return None

    def inline_input(prompt=""):
        # Outside a VS Code notebook, behave exactly like the normal input()
        if "__vsc_ipynb_file__" not in shell.user_ns:
            return type(kernel).raw_input(kernel, prompt)
        prompt = str(prompt)
        token = secrets.token_hex(16)
        with socket.socket() as server:
            server.bind(("127.0.0.1", 0))
            server.listen()
            server.settimeout(0.2)  # short, so the Stop button still works
            box = {"prompt": prompt, "port": server.getsockname()[1], "token": token}
            sys.stdout.flush()
            sys.stderr.flush()
            handle = display({MIME: box, "text/plain": prompt}, raw=True, display_id=True)
            value = None
            try:
                while value is None:
                    try:
                        conn, _ = server.accept()
                    except socket.timeout:
                        continue
                    with conn:
                        value = read_reply(conn, token)
            finally:
                done = {"prompt": prompt, "value": value, "done": True}
                handle.update({MIME: done, "text/plain": prompt + (value or "")}, raw=True)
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
