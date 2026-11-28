-- Placeholder menu until the real menu arrives. Prices in rupiah. Only inserted into an empty menu.
insert into categories (name, sort) values
  ('Teh Tarik', 1), ('Kopi', 2), ('Minuman Lain', 3), ('Makanan', 4)
on conflict (name) do nothing;

insert into menu_items (category_id, name, price_instore, price_grab, sort)
select c.id, m.name, m.instore, m.grab, m.sort
from (values
  ('Teh Tarik', 'Teh Tarik Panas', 12000, 15000, 1),
  ('Teh Tarik', 'Teh Tarik Dingin', 14000, 17000, 2),
  ('Teh Tarik', 'Teh Tarik Halia', 15000, 18500, 3),
  ('Kopi', 'Kopi Tarik', 14000, 17000, 1),
  ('Kopi', 'Kopi Susu Gula Aren', 18000, 22000, 2),
  ('Minuman Lain', 'Milo Dinosaur', 20000, 25000, 1),
  ('Minuman Lain', 'Es Jeruk', 10000, 12500, 2),
  ('Makanan', 'Roti Canai', 15000, 18500, 1),
  ('Makanan', 'Nasi Lemak', 25000, 31000, 2),
  ('Makanan', 'Mie Goreng', 22000, 27500, 3)
) as m(cat, name, instore, grab, sort)
join categories c on c.name = m.cat
where not exists (select 1 from menu_items);
