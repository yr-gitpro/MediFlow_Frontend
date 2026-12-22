-- MediFlow Supabase Seed Data (Medication Catalog)
-- Matches MEDICATION_CATALOG in js/constants.js (idempotent).

insert into public.inventory (id, name, dose, unit_price, stock, low_stock_threshold)
values
    ('med-paracetamol', 'Paracetamol 500mg', '500mg', 0.50, 120, 25),
    ('med-amoxicillin', 'Amoxicillin 500mg', '500mg', 1.25, 60, 15),
    ('med-ibuprofen', 'Ibuprofen 400mg', '400mg', 0.75, 80, 20),
    ('med-cetirizine', 'Cetirizine 10mg', '10mg', 0.60, 50, 15),
    ('med-omeprazole', 'Omeprazole 20mg', '20mg', 1.10, 40, 12),
    ('med-azithromycin', 'Azithromycin 250mg', '250mg', 2.50, 18, 10),
    ('med-ors', 'ORS Sachet', '1 sachet', 0.80, 90, 20),
    ('med-metformin', 'Metformin 500mg', '500mg', 0.90, 8, 15)
on conflict (id) do nothing;

-- Staff role promotion template:
-- Invite staff accounts via Supabase Dashboard -> Authentication -> Users,
-- then promote their role using the SQL Editor (runs as postgres / service role):
--
-- update public.profiles set role = 'reception' where email = 'reception@yourclinic.com';
-- update public.profiles set role = 'doctor'    where email = 'doctor@yourclinic.com';
-- update public.profiles set role = 'pharmacy'  where email = 'pharmacy@yourclinic.com';
-- update public.profiles set role = 'billing'   where email = 'billing@yourclinic.com';
