import { AccountsService, accountsService } from "./accounts/services/AccountsService";
import { BenefitsService, benefitsService } from "./benefits/services/BenefitsService";
import { BillsService, billsService } from "./bills/services/BillsService";
import { PlaidService, plaidService } from "./plaid/services/PlaidService";
import { TransactionsService, transactionsService } from "./transactions/services/TransactionsService";
import { SeedService, seedService } from "./seed/services/SeedService";
import { UserService, userService } from "./users/services/UserService";

export class Container {
  private static instance: Container;

  public readonly accountsService: AccountsService;
  public readonly benefitsService: BenefitsService;
  public readonly billsService: BillsService;
  public readonly plaidService: PlaidService;
  public readonly transactionsService: TransactionsService;
  public readonly seedService: SeedService;
  public readonly userService: UserService;

  constructor() {
    this.accountsService = accountsService;
    this.benefitsService = benefitsService;
    this.billsService = billsService;
    this.plaidService = plaidService;
    this.transactionsService = transactionsService;
    this.seedService = seedService;
    this.userService = userService;
  }

  public static getInstance(): Container {
    if (!Container.instance) {
      Container.instance = new Container();
    }
    return Container.instance;
  }
}

export const container = Container.getInstance();
