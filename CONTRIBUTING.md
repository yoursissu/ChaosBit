# Contributing to ChaosBit

Thank you for your interest in contributing!

## How to contribute

1. **Fork** the repository on GitHub.
2. **Clone** your fork locally:
   ```bash
   git clone https://github.com/<your-username>/chaosbit.git
   cd chaosbit
   ```
3. **Create a feature branch** from `main`:
   ```bash
   git checkout -b feature/your-feature-name
   ```
4. **Make your changes** and keep commits focused and descriptive.
5. **Commit** your work:
   ```bash
   git add .
   git commit -m "feat: describe your change"
   ```
6. **Push** your branch:
   ```bash
   git push origin feature/your-feature-name
   ```
7. **Open a Pull Request** against `main` on GitHub and describe what you changed and why.

## Reporting bugs

When filing an issue, please include:

- What happened
- What you expected to happen
- Steps to reproduce
- A screenshot (if applicable)

## Security

Never commit API keys, tokens, passwords, or any other credentials to the repository. Use environment variables and keep secrets in `.env` (which is gitignored). If you discover a leaked secret, rotate it immediately and report it privately.