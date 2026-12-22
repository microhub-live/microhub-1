-- Inventory R1.0 (applied as migration inventory_r1_0, 2026-12-22) – reference notes
-- Pogo Pin Stock
--   pin_lists(kind group/type/brand/reason/project, name, sort, active): dropdown lists users can extend (read: any pogopin user; write only via RPC)
--   pins: fixed group/type CHECKs dropped; new location, unit_cost (rate), vendor, remarks, updated_at
--   log.ref: invoice / PO / inward reference (hook for the later Inward / PR link)
--   RPCs: pin_list_add(kind, name) [project: admin/storekeeper, others: admin], pin_list_remove(kind, name) [admin],
--         pin_projects() = pm_projects + added codes + codes used before,
--         change_stock(..., p_ref), receive_stock(pin, qty, ref, vendor), add_pin(... location, rate, vendor, remarks), edit_pin(... same), bulk_import (any group/type)
-- General Inventory
--   inv_items: part_no, make, vendor, department (default General), remarks
--   inv_movements: source (default manual), source_ref, project_code – for the later Inward / PR link
--   inv_lists(kind department, name): Electrical / Mechanical / General + user additions

-- Inventory R1.1 (migration inv_item_prefix_code): inv_items.prefix; before-insert trigger gives code PREFIX-001, PREFIX-002 …
--   (running number per prefix); code and prefix cannot change after the item exists

-- Inventory R1.2 (migration pins_specification): pins.series, tip_style, tip_dia, collar_height, current_a, full_length, travel,
--   spring_force, plating, termination; pin_lists kinds tipstyle / plating / termination; add_pin / edit_pin take p_spec jsonb

-- Inventory R1.3 (migration pins_spec_required): add_pin / edit_pin require collar_height, current_a, spring_force (numbers);
--   Series / model no longer on screen (part number is the model)

-- Inventory R1.5 (migration pins_spec_required_tip_style): tip_style also compulsory in add_pin / edit_pin
