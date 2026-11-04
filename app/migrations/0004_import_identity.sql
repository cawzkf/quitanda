-- Exported PDFs can differ byte-for-byte while containing the same bank transactions.
ALTER TABLE entries ADD COLUMN import_subject TEXT;
ALTER TABLE entries ADD COLUMN import_identity TEXT;
CREATE UNIQUE INDEX entries_import_content ON entries(import_subject, import_identity);
