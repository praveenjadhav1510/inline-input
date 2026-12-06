# Inline Input for Jupyter
Answer Python `input()` below the notebook cell instead of in the top bar, like Colab.

![Input box below a notebook cell](images/demo.png)


## Use
Install, restart any running kernel, then run `name = input("Name: ")`.

The extension sets itself up by adding `00-vscode-inline-input.py` to your default IPython profile's startup folder.

## Turn off
Run **Inline Input: Disable** from the Command Palette, and do this before uninstalling.
Run **Inline Input: Enable** to turn it back on.

## Limits
- Python kernels using the default IPython profile
- `getpass()` still uses the top bar
- Separate remote Jupyter servers are not supported

## Troubleshooting
- Run **Inline Input: Show Log** from the Command Palette to see what happened.
- If the box says it could not reach the kernel, press Enter to retry. If it keeps failing, click **Interrupt** and run the cell again.
- Only one copy of this extension should be installed. The extension warns you if it finds another.
