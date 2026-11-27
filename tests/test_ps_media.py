import subprocess
res = subprocess.run(['powershell', '-NoProfile', '-Command', '(New-Object -ComObject WScript.Shell).SendKeys([char]175)'], capture_output=True, text=True)
print("Returncode:", res.returncode, "stdout:", res.stdout, "stderr:", res.stderr)
