import type { Metadata } from 'next';
import CustomersTable from '@/app/ui/customers/table';
import { fetchFilteredCustomers } from '@/app/lib/data';

export const metadata: Metadata = {
  title: 'Customers',
};

type SearchParams = {
  query?: string;
};

export default async function Page(props: {
  searchParams?: Promise<SearchParams>;
}) {
  const searchParams = await props.searchParams;
  const query = searchParams?.query ?? '';
  const customers = await fetchFilteredCustomers(query);

  return <CustomersTable customers={customers} />;
}