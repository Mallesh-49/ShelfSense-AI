-- Seed sustainability achievement definitions
INSERT INTO achievements (code, title, description, icon_key, category, threshold, unit)
VALUES
    ('waste_warrior', 'Waste Warrior', 'Log at least 5 consumed items with a waste rate under 15%.', 'shield', 'Waste Reduction', 5.00, 'consumed items'),
    ('smart_shopper', 'Smart Shopper', 'Complete 3 or more items from your Smart Shopping List.', 'bag', 'Planning', 3.00, 'purchased items'),
    ('zero_waste_week', 'Zero Waste Week', 'Record no food waste across the last 7 days while consuming food.', 'leaf', 'Consistency', 7.00, 'clean days'),
    ('expiry_hero', 'Expiry Saver', 'Save at least Rs. 500 worth of groceries by logging them as consumed.', 'sparkles', 'Savings', 500.00, 'INR saved'),
    ('pantry_organizer', 'Kitchen Curator', 'Maintain 10 or more active grocery items with expiration dates tracked.', 'package', 'Inventory', 10.00, 'items tracked'),
    ('indian_chef', 'Home Chef', 'Generate or save 2 regional Indian recipes to rescue pantry ingredients.', 'chef', 'Cooking', 2.00, 'recipes saved')
ON CONFLICT (code) DO NOTHING;
