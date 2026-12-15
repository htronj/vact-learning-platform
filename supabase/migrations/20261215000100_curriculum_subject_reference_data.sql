-- Keep these subject codes stable and preserve any existing row for a code.
insert into core.subjects (id, code, name, sort_order)
values
  ('00000000-0000-4000-8000-000000000101', 'vi', 'Tiếng Việt', 1),
  ('00000000-0000-4000-8000-000000000102', 'en', 'Tiếng Anh', 2),
  ('00000000-0000-4000-8000-000000000103', 'math', 'Toán học', 3),
  ('00000000-0000-4000-8000-000000000104', 'sci', 'Tư duy khoa học', 4)
on conflict (code) do nothing;
