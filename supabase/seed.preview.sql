-- Synthetic records for local development and the dedicated preview project.
insert into core.preview_examples (id, title)
values
  (1, 'Tiếng Việt — Đọc hiểu'),
  (2, 'Toán — Lập luận định lượng')
on conflict (id) do update set title = excluded.title;
