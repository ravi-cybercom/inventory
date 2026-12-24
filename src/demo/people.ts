/** The people who can sign in to the test shop. The same list is made in people.sql. */
export const PASSWORD = 'demo1234'
export const PEOPLE: [role: string, name: string, email: string, sees: string][] = [
  ['Super admin', 'Sunita Super', 'superadmin@example.com', 'Everything, and chooses the menus of everyone else'],
  ['Admin', 'Asha Admin', 'admin@example.com', 'Everything the super admin leaves on'],
  ['Manager', 'Manoj Manager', 'manager@example.com', 'Runs the shop, without settings'],
  ['Cashier', 'Kavya Cashier', 'cashier@example.com', 'The sales counter'],
  ['Store keeper', 'Suresh Store', 'stock@example.com', 'Products, stock and purchases'],
  ['Accountant', 'Anita Accounts', 'accounts@example.com', 'Money and reports'],
  ['HR', 'Harish HR', 'hr@example.com', 'Staff, attendance and pay'],
  ['Delivery staff', 'Dinesh Delivery', 'delivery@example.com', 'Deliveries given to them'],
]
