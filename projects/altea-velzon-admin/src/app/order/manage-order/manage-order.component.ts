import { Component, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { BarcodeWedge, OrderMgrUiService, BrowseCatalogComponent } from 'ng-altea-common';
import { DashboardService, NgBaseComponent } from 'ng-common';
import { ContactSelect2Component } from 'projects/ng-altea-common/src/lib/order-mgr/contact-select2/contact-select2.component';
import { BehaviorSubject, Observable, take, takeUntil } from 'rxjs';
import { Contact, Gift, MenuItem, Order, OrderLine, OrderState } from 'ts-altea-model';
import { buildInvoiceUbl } from 'ts-altea-logic';





export enum PosOrderMode {
  start = 'start',
  buyGift = 'buyGift',
  compose = 'compose',
  plan = 'plan',
  contact = 'contact',
  pay = 'pay',
  cancel = 'cancel',
  invoice = 'invoice'
}



@Component({
  selector: 'ngx-altea-manage-order',
  templateUrl: './manage-order.component.html',
  styleUrls: ['./manage-order.component.scss'],
})
export class ManageOrderComponent extends NgBaseComponent implements OnInit, OnDestroy {

  defaultServiceOrder = ['start', 'compose', 'plan', 'contact', 'pay']
  defaultProductOrder = ['start', 'compose', 'contact', 'pay']

  debug = false

  @ViewChild('editContact') public editContact: ContactSelect2Component;

  menu = [
    new MenuItem('new-reserv', 'always'),
    new MenuItem('buy-gift', 'always')

  ]

  //mode: PosOrderMode = PosOrderMode.pland

  modeChanges: BehaviorSubject<string> = new BehaviorSubject<string>(null)

  showPersonSelect = false


  showConfirm = false

  /** Zebra DS2278 (and any keyboard wedge) on this order screen. */
  private wedge: BarcodeWedge

  private readonly onScanKey = (event: KeyboardEvent) => {
    this.wedge.handle(event)
  }

  private readonly onScanInput = (event: Event) => {
    const target = event.target
    if (!(target instanceof HTMLInputElement) || target.id !== 'search-options')
      return
    this.wedge.noteSearchValue(target.value)
  }

  constructor(protected route: ActivatedRoute, protected orderMgrSvc: OrderMgrUiService, protected dashboardSvc: DashboardService) {
    super()

    this.route.params.subscribe(async params => {
      if (params && params['id']) {

        console.error(params['id'])

        const orderId = params['id']

        if (orderId) {
          let order = await this.orderMgrSvc.loadOrder$(orderId)

          if (order) {
            this.showConfirm = true
            this.changeMode('pay')
          }

          var isNew = this.orderMgrSvc.order.isNew()
          console.warn(isNew)

        }
      }
    })

    this.dashboardSvc.showSearch = true

    this.wedge = new BarcodeWedge(code => this.orderMgrSvc.scanBarcode(code))

    this.dashboardSvc.search$.pipe(takeUntil(this.ngUnsubscribe)).subscribe(searchString => {
      this.orderMgrSvc.searchProductsOld(searchString)
    })

  }

  async ngOnInit() {
    document.addEventListener('keydown', this.onScanKey, true)
    document.addEventListener('input', this.onScanInput, true)
  }

  override ngOnDestroy() {
    document.removeEventListener('keydown', this.onScanKey, true)
    document.removeEventListener('input', this.onScanInput, true)
    this.wedge?.dispose()
    super.ngOnDestroy()
  }

  get mode(): string {
    return this.orderMgrSvc.mode
  }

  set mode(newMode: string) {
    this.orderMgrSvc.changeMode(newMode)
  }

  changeMode(newMode: string) {

    console.warn('new mode', newMode)

    this.orderMgrSvc.changeMode(newMode)

  }


  addProduct() {

    this.mode = 'compose'

    // this.orderMgrSvc.order.hasPlanningLines()

  }


  /** method called when 'Continue' is pushed in the OrderComponent */
  orderContinue() {

    var currentMode = this.mode

    var steps: string[]

    if (this.orderMgrSvc.order.needsPlanning()) {
      steps = this.defaultServiceOrder
    } else {
      steps = this.defaultProductOrder
    }


    var idx = steps.indexOf(currentMode)

    if (idx < steps.length - 1) {
      var nextMode = steps[idx + 1]
      this.changeMode(nextMode)
    }

    this.showConfirm = this.showConfirmButton()


  }


  showConfirmButton(): boolean {

    const order = this.orderMgrSvc.order

    if (!order)
      return false

    if (order.state == OrderState.creation) {

      const needsPlanning = order.needsPlanning()

      /** if contact specified and 
       *    product only order 
       *    OR service order and start date selected) */
      if (order.contactId && ((!needsPlanning && order.paid > 0) || order.start)) {
        return true
      }
    } else {

      return true

    }

    return false

  }

  contactSelected(contact: Contact) {
    console.warn(contact)

    this.editContact.contact = contact

    //if (this.newGift)

    this.showConfirm = this.showConfirmButton()
  }

  /*
  if (order.src == OrderSource.pos && order.state == OrderState.creation) {
           
    const hasServices = order.hasServices()

    if (order.contactId && (!hasServices || order.start)) {
        return OrderState.created
    }
}
    */


  orderLineSelected(orderLine: OrderLine) {

    this.changeMode(PosOrderMode.compose)

  }

  cancelOrder(order: Order) {

    this.changeMode(PosOrderMode.cancel)

  }


  async exportUbl(): Promise<void> {
    const invoice = this.orderMgrSvc.invoice
    const branch = this.orderMgrSvc.branch

    if (!invoice || !branch) {
      console.error('Cannot export UBL: invoice or branch missing')
      return
    }

    // Dynamically import ubl-builder to keep it out of the initial bundle
    const [ublMain, ublCac] = await Promise.all([
      import('ubl-builder'),
      import('ubl-builder/lib/ubl21/CommonAggregateComponents') as any
    ])

    const xml = buildInvoiceUbl(invoice, branch, ublMain, ublCac)

    const customerName = (invoice.company || invoice.to?.name || '').replace(/\s+/g, '_')
    const fileName = `invoice-${invoice.num || 'export'}${customerName ? '-' + customerName : ''}.xml`
    const blob = new Blob([xml], { type: 'application/xml' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = fileName
    a.click()
    URL.revokeObjectURL(url)
  }

  printInvoice(): void {
    const printContent = document.getElementById('invoice');
    if (printContent) {
      const printWindow = window.open('', '_blank', 'width=800,height=600');
      if (printWindow) {
        const bootstrapStylesheet = document.querySelector('link[href*="bootstrap"]')?.outerHTML || '';

        printWindow.document.open();
        printWindow.document.write(`
                <html>
                <head>
                    <title>Factuur</title>
                    <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.2.3/dist/css/bootstrap.min.css" rel="stylesheet" integrity="sha384-rbsA2VBKQhggwzxH7pPCaAqO46MgnOM80zW1RWuH61DGLwZJEdK2Kadq2F9CUG65" crossorigin="anonymous">
                    <style>
                        /* Add custom styles for the printed version here */
                        body { font-family: Arial, sans-serif; }
                        #invoice { margin: 20px; }
                    </style>
                </head>
                <body onload="window.print();window.close();">
                
                    ${printContent.innerHTML}

                      <script src="https://cdn.jsdelivr.net/npm/bootstrap@5.2.3/dist/js/bootstrap.bundle.min.js" integrity="sha384-kenU1KFdBIe4zVF0s0G1M5b4hcpxyD9F7jL+jjXkk+Q2h455rYXK/7HAuoJl+0I4" crossorigin="anonymous"></script>
                </body>
                </html>
            `);
        printWindow.document.close();
      }
    }
  }




  newGift(gift: Gift) {

    console.error(gift)

    if (!gift)
      return

    if (gift.isAmount())
      this.changeMode(PosOrderMode.contact)
    else
      this.changeMode(PosOrderMode.compose)


  }


  timeSlotSelected(slot) {
    this.changeMode(PosOrderMode.contact)
  }


  async menuClicked(menuItem) {

    console.error(menuItem)

    if (!menuItem)
      return


    switch (menuItem.code) {

      case 'new-reserv':

        this.showConfirm = false
        await this.orderMgrSvc.newOrder()

        // in order to trigger the BrowseCatalogComponent catalog component to show root folders
        this.changeMode('showRootFolders')


        this.changeMode(PosOrderMode.compose)


        break


      case 'buy-gift':

        await this.orderMgrSvc.newOrder()

        this.changeMode(PosOrderMode.buyGift)

        break

      default:


    }





  }



  test() {

  }







}
