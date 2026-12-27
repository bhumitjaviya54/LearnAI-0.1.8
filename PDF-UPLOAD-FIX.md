# LearnAI 0.1.8 PDF upload recovery

This release includes the isolated PDF reader and automatic retries. Install the whole project using START-HERE.txt.

To check an upload problem locally, open [the health page](http://localhost:5000/health) while LearnAI is running. It should display **OK**. Try the PDF that failed, then try a small searchable PDF. If the first file fails, check that the second upload still works.

## If the document still fails

- If the API stays online, follow the upload message. For a scan with no searchable text, run OCR and save a searchable PDF. For a password-protected document, use an unlocked copy you have permission to read. For an unsupported PDF, re-export it from the original document.
- The default upload size is 15 MB. The reader accepts up to 750 pages and 1.5 million extracted characters. Split large documents into smaller sections if needed.
- If the entire backend still exits, stop watch mode with Ctrl+C. In the same backend Command Prompt, run `node -v`, then `node --trace-uncaught --trace-exit server.js`. Repeat the upload. Only if the process exits, run `echo %ERRORLEVEL%` immediately. Keep the Node version, exit code, and first error line. Remove credentials, document contents, and personal information before sharing any logs.

## What changed

The API runs the PDF reader in a separate Node process. It reads up to 16 pages at a time and skips unnecessary metadata. If the reader stops unexpectedly, LearnAI tries again automatically in a fresh process, one page at a time. All three attempts share a 45-second deadline. A successful retry logs `LearnAI PDF reader recovered` in the terminal. These retries happen before any database write, so a single request can create at most one document.

If the reader still fails, the app returns an error for that upload. You can try another file with the same server. A document rejected for missing text, a password, or exceeding the limits is never retried automatically. The change does not repair damaged PDFs or add OCR.

Run `node --test test/parser.test.js` from the backend directory to check reader recovery. The tests deliberately stop child processes, so exit messages are expected.
