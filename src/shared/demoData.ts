import { computeClusterKey } from './clustering'
import type { EmailAttachment, EmailMessage, FolderLabel } from './types'

export const FOLDER_COLOR_PALETTE = [
  '#D95D39', // Terracotta
  '#2E7D6B', // Pine / Sage
  '#3B6EA5', // Cobalt
  '#8B5CF6', // Violet
  '#C48B28', // Ochre
  '#BE4B7B', // Berry
  '#0F766E', // Teal
  '#57534E'  // Warm Stone
]

export function createDemoFolders(): { railFolders: FolderLabel[]; allLabels: FolderLabel[] } {
  const railFolders: FolderLabel[] = [
    { id: 'lbl_shopping', name: 'Shopping', color: '#D95D39', type: 'user', messageCount: 0, side: 'left' },
    { id: 'lbl_finances', name: 'Finances', color: '#2E7D6B', type: 'user', messageCount: 0, side: 'left' },
    { id: 'lbl_utilities', name: 'Utilities', color: '#C48B28', type: 'user', messageCount: 0, side: 'left' },
    { id: 'lbl_kids', name: 'Kids', color: '#8B5CF6', type: 'user', messageCount: 0, side: 'right' },
    { id: 'lbl_travel', name: 'Travel', color: '#3B6EA5', type: 'user', messageCount: 0, side: 'right' },
    { id: 'lbl_receipts', name: 'Receipts', color: '#0F766E', type: 'user', messageCount: 0, side: 'right' }
  ]

  // Extra existing sub-tags that stay preserved when moving into a top-level folder
  const extraLabels: FolderLabel[] = [
    { id: 'lbl_isaiah', name: 'isaiah', color: '#6366F1', type: 'user', messageCount: 0 },
    { id: 'lbl_zoe', name: 'zoe', color: '#EC4899', type: 'user', messageCount: 0 },
    { id: 'lbl_tax', name: 'tax-2025', color: '#14B8A6', type: 'user', messageCount: 0 }
  ]

  return {
    railFolders,
    allLabels: [...railFolders, ...extraLabels]
  }
}

export function createDemoEmails(): EmailMessage[] {
  const emails: EmailMessage[] = []
  let seq = 1
  const now = Date.now()
  const dayMs = 86_400_000

  const add = (params: {
    fromName: string
    fromEmail: string
    subject: string
    snippet: string
    bodyPreview?: string
    daysAgo: number
    threadId?: string
    extraLabels?: string[]
    isUnread?: boolean
    hasAttachments?: boolean
    attachments?: EmailAttachment[]
  }) => {
    const ts = now - Math.round(params.daysAgo * dayMs)
    const id = `demo_${String(seq++).padStart(4, '0')}`
    const attachments = params.attachments ?? []
    const email: EmailMessage = {
      id,
      threadId: params.threadId || `thread_${id}`,
      fromName: params.fromName,
      fromEmail: params.fromEmail,
      subject: params.subject,
      snippet: params.snippet,
      bodyPreview: params.bodyPreview || `${params.snippet}\n\n— Sent from ${params.fromName} <${params.fromEmail}>`,
      dateIso: new Date(ts).toISOString(),
      timestamp: ts,
      labelIds: ['INBOX', ...(params.isUnread ? ['UNREAD'] : []), ...(params.extraLabels || [])],
      isUnread: Boolean(params.isUnread),
      hasAttachments: Boolean(params.hasAttachments || attachments.length > 0),
      attachments
    }
    email.clusterKey = computeClusterKey(email)
    emails.push(email)
  }

  // 1. Large Amazon "On the way / Delivered" shipping stack (28 items, including 1 subtle warranty/recall outlier)
  const amazonItems = [
    'USB-C 100W GaN Fast Charger',
    'OXO Good Grips Salad Spinner',
    'Anker MagGo Wireless Charging Station',
    'Lego Botanicals Wildflower Bouquet',
    'Merino Wool Running Socks (3-Pack)',
    'Kinto Travel Tumbler 500ml',
    'Philips Hue White & Color Bulb',
    'CeraVe Moisturising Lotion 1L',
    'SanDisk Extreme 1TB Portable SSD',
    'Stanley Quencher H2.0 Tumbler',
    'AeroPress Paper Micro-Filters (350 Pack)',
    'Dyson V11 Replacement HEPA Filter',
    'Apple AirTag 4-Pack',
    'Breville Knock Box Mini',
    'Bunnings Heavy Duty Cable Ties',
    'Logitech MX Master 3S Wireless Mouse',
    'Kindle Paperwhite Fabric Cover',
    'Nespresso Descaling Kit',
    'Bosch Windshield Wiper Blades',
    'Thermos Funtainer Kids Food Jar',
    'Brother Label Maker Tape 12mm',
    'Elgato Stream Deck Mini',
    'Hydro Flask Wide Mouth Lid',
    'Command Picture Hanging Strips',
    'Panasonic Eneloop AA Batteries',
    'Moleskine Classic Notebook Ruled',
    'Microfiber Cleaning Cloths (12 Pack)'
  ]

  amazonItems.forEach((item, idx) => {
    add({
      fromName: 'Amazon.com.au',
      fromEmail: 'ship-confirm@amazon.com.au',
      subject: `Your Amazon.com.au order of "${item}" is on the way`,
      snippet: `Good news! Your package containing ${item} has been dispatched and is expected to arrive tomorrow by 8pm. Track your delivery in Your Orders.`,
      bodyPreview: `Hello,\n\nYour package containing ${item} is on the way!\nEstimated delivery: Tomorrow before 8:00 PM\nOrder #503-${1122334 + idx * 137}-${881200 + idx * 91}\n\nTrack your package anytime in Your Orders on Amazon.com.au.`,
      daysAgo: 2 + idx * 14,
      isUnread: idx < 4
    })
  })

  // Outlier planted inside the same Amazon shipping stack so users can test thumbing & pulling it out!
  add({
    fromName: 'Amazon.com.au',
    fromEmail: 'ship-confirm@amazon.com.au',
    subject: `Your Amazon.com.au order of "Sony WH-1000XM5 (Warranty Receipt - Keep!)" is on the way`,
    snippet: `IMPORTANT TAX INVOICE ATTACHED: Sony WH-1000XM5 Noise Cancelling Headphones ($549.00) — includes 3-year extended warranty serial #SN-992814.`,
    bodyPreview: `Hello,\n\nYour package containing Sony WH-1000XM5 Headphones ($549.00) is on the way.\n\nAttached: Tax Invoice & 3-Year Extended Warranty Certificate (Serial #SN-992814).\nKeep this email for insurance or warranty claims.`,
    daysAgo: 23,
    hasAttachments: true,
    attachments: [
      { filename: 'Sony_WH1000XM5_TaxInvoice.pdf', mimeType: 'application/pdf', sizeBytes: 291_400 },
      { filename: 'Extended_Warranty_3Yr.pdf', mimeType: 'application/pdf', sizeBytes: 1_482_100 }
    ],
    isUnread: true
  })

  // 2. Bank monthly e-statements (18 items)
  const months = [
    'October 2026', 'September 2026', 'August 2026', 'July 2026', 'June 2026', 'May 2026',
    'April 2026', 'March 2026', 'February 2026', 'January 2026', 'December 2025', 'November 2025',
    'October 2025', 'September 2025', 'August 2025', 'July 2025', 'June 2025', 'May 2025'
  ]
  months.forEach((month, idx) => {
    add({
      fromName: 'Commonwealth Bank',
      fromEmail: 'statements@commbank.com.au',
      subject: `Your monthly e-statement for ${month} is ready`,
      snippet: `Your Smart Access & NetBank Saver e-statement for ${month} (Account ending in 4821) is now available to view in NetBank.`,
      daysAgo: 5 + idx * 30,
      hasAttachments: true,
      attachments: [
        {
          filename: `CommBank_Statement_${month.replace(/\s+/g, '_')}.pdf`,
          mimeType: 'application/pdf',
          sizeBytes: 380_000 + idx * 14_500
        }
      ],
      extraLabels: idx < 3 ? ['lbl_tax'] : []
    })
  })

  // 3. Electricity Utility Bills (16 items)
  for (let i = 0; i < 16; i++) {
    const amount = (168 + ((i * 37) % 140) + 0.45).toFixed(2)
    add({
      fromName: 'Origin Energy',
      fromEmail: 'billing@originenergy.com.au',
      subject: `Your electricity bill is ready - $${amount} due on ${10 + (i % 15)}/${((11 - i + 24) % 12) + 1}/2026`,
      snippet: `Hi there, your latest electricity bill for 42 Acacia Ave is ready. Total amount due: $${amount}. Direct debit is scheduled automatically.`,
      daysAgo: 7 + i * 31,
      hasAttachments: true,
      attachments: [
        { filename: `Origin_Electricity_Bill_${2026 - Math.floor(i / 12)}.pdf`, mimeType: 'application/pdf', sizeBytes: 196_000 + i * 6_200 }
      ],
      isUnread: i === 0
    })
  }

  // 4. Uber Trip Receipts (15 items)
  const destinations = [
    'Melbourne Airport T2', 'Southern Cross Station', 'Flinders Street', 'Fitzroy North',
    'South Yarra', 'Carlton Gardens', 'Richmond Station', 'Docklands',
    'Melbourne Airport T1', 'St Kilda Pier', 'Collingwood', 'Brunswick East',
    'Crown Promenade', 'Queen Victoria Market', 'Southbank'
  ]
  destinations.forEach((dest, idx) => {
    const fare = (18 + ((idx * 11) % 52) + 0.8).toFixed(2)
    add({
      fromName: 'Uber Receipts',
      fromEmail: 'noreply@uber.com',
      subject: `Your receipt from Uber - Trip to ${dest} ($${fare})`,
      snippet: `Thanks for riding with Uber. Total charged: $${fare} AUD on Visa ending in 7712. Trip to ${dest}.`,
      daysAgo: 4 + idx * 19
    })
  })

  // 5. Kids school & activities (already labelled with 'isaiah' and 'zoe'!)
  for (let i = 0; i < 11; i++) {
    add({
      fromName: 'Northside Primary School',
      fromEmail: 'office@northsideps.edu.au',
      subject: `Weekly Parent Bulletin - Term ${(i % 4) + 1} Week ${(i % 9) + 1}`,
      snippet: `Dear Families, here is this week's newsletter including excursion permission slips, assembly dates, and library reminders for Isaiah & Zoe.`,
      daysAgo: 3 + i * 7,
      extraLabels: i % 2 === 0 ? ['lbl_isaiah', 'lbl_zoe'] : ['lbl_isaiah'],
      isUnread: i < 2
    })
  }

  for (let i = 0; i < 8; i++) {
    add({
      fromName: 'Splash Swim Academy',
      fromEmail: 'hello@splashswim.com.au',
      subject: `Reminder: Zoe's Saturday Swimming Lesson #${400 + i}`,
      snippet: `Friendly reminder that Zoe's Level 4 squad class is tomorrow at 9:30 AM in Lane 3. Please bring goggles and swim cap.`,
      daysAgo: 6 + i * 14,
      extraLabels: ['lbl_zoe']
    })
  }

  for (let i = 0; i < 7; i++) {
    add({
      fromName: 'Metro Junior Soccer',
      fromEmail: 'fixtures@metrojuniorsoccer.org',
      subject: `Saturday Match Fixture & Pitch Map - Round ${12 - i}`,
      snippet: `U10 Tigers (Isaiah) kick off at 10:15 AM at Parkside Reserve Pitch 2. Orange duty roster attached.`,
      daysAgo: 8 + i * 14,
      extraLabels: ['lbl_isaiah']
    })
  }

  // 6. NBN Internet Invoices (12 items)
  for (let i = 0; i < 12; i++) {
    add({
      fromName: 'Aussie Broadband',
      fromEmail: 'billing@aussiebroadband.com.au',
      subject: `Invoice #ABB-2026-${9900 - i * 12} for your NBN 100/20 service`,
      snippet: `Your monthly invoice of $89.00 AUD has been paid via AutoPay. No further action required.`,
      daysAgo: 11 + i * 30,
      hasAttachments: true,
      attachments: [
        { filename: `ABB-2026-${9900 - i * 12}.pdf`, mimeType: 'application/pdf', sizeBytes: 142_500 }
      ]
    })
  }

  // 7. Spam/Promo emails from ONE sender with DIFFERENT subjects (great for testing "All from this sender"!)
  const promoSubjects = [
    'FLASH SALE: 48 Hours Only — Up to 60% Off Tech!',
    'Don’t miss out! Your $20 voucher expires tonight',
    'Weekend Mega Deals: Robot Vacuums from $199',
    'Black Friday Early Access Starts NOW',
    'Top 10 Kitchen Gadgets Everyone Is Buying',
    'Mid-Year Clearance: Huge Savings on TVs & Audio',
    'Final Hours! Extra 15% Off Sitewide',
    'New Arrivals: Smart Home Essentials Under $50',
    'VIP Member Exclusive: Free Express Shipping Today',
    'Price Drop Alert on items you viewed'
  ]
  promoSubjects.forEach((subject, idx) => {
    add({
      fromName: 'MegaDeals Daily',
      fromEmail: 'deals@megadeals.example.com',
      subject,
      snippet: `Shop today's biggest bargains before stock runs out. Unsubscribe anytime at the bottom of this email.`,
      daysAgo: 1 + idx * 5,
      isUnread: true
    })
  })

  // 8. LinkedIn notification spam stack (14 items)
  const liPeople = [
    'Sarah Chen', 'Marcus Vance', 'Priya Patel', 'Liam O’Connor', 'Hannah Brooks',
    'David Kim', 'Chloe Nguyen', 'Ben Taylor', 'Elena Rostova', 'Tom Wright',
    'Maya Lin', 'Samira Haddad', 'Owen Murphy', 'Grace Kelly'
  ]
  liPeople.forEach((person, idx) => {
    add({
      fromName: 'LinkedIn',
      fromEmail: 'notifications-noreply@linkedin.com',
      subject: `You appeared in ${12 + idx * 3} searches this week — connect with ${person}`,
      snippet: `See who viewed your profile and catch up on posts from ${person} and your network.`,
      daysAgo: 2 + idx * 9,
      isUnread: idx < 5
    })
  })

  // 9. Travel confirmations (5 items)
  const flights = ['Sydney (SYD)', 'Brisbane (BNE)', 'Hobart (HBA)', 'Adelaide (ADL)', 'Queenstown (ZQN)']
  flights.forEach((city, idx) => {
    add({
      fromName: 'Qantas Airways',
      fromEmail: 'bookings@qantas.com.au',
      subject: `Booking confirmation #QF${8821 + idx * 31} - Flight to ${city}`,
      snippet: `Thank you for flying with Qantas. Your e-ticket itinerary and baggage allowance for ${city} are attached.`,
      daysAgo: 18 + idx * 55,
      hasAttachments: true,
      attachments: [
        { filename: `Qantas_eTicket_QF${8821 + idx * 31}.pdf`, mimeType: 'application/pdf', sizeBytes: 356_200 },
        { filename: 'Baggage_Guide.pdf', mimeType: 'application/pdf', sizeBytes: 1_120_000 }
      ]
    })
  })

  // 9b. Cross-vendor shipping updates (eBay & Australia Post — stack with Amazon in Smart mode!)
  const ebayItems = [
    'Vintage Mechanical Keyboard Keycaps',
    'Canon EF 50mm Lens Hood',
    'Cast Iron Skillet Handle Cover',
    'Bicycle Pannier Waterproof Bag',
    'ESP32 DevKitC Microcontroller (3-Pack)'
  ]
  ebayItems.forEach((item, idx) => {
    add({
      fromName: 'eBay',
      fromEmail: 'ebay@reply1.ebay.com.au',
      subject: `Your eBay order of "${item}" is on the way`,
      snippet: `Your item "${item}" has been dispatched by the seller. Track your parcel delivery online.`,
      daysAgo: 6 + idx * 21
    })
  })

  const ausPostParcels = ['AP982341201AU', 'AP982341540AU', 'AP982342119AU', 'AP982343008AU']
  ausPostParcels.forEach((tracking, idx) => {
    add({
      fromName: 'Australia Post',
      fromEmail: 'noreply@notifications.auspost.com.au',
      subject: `Your AusPost parcel #${tracking} is out for delivery today`,
      snippet: `Good news — your parcel is on board for delivery today between 10am and 2pm.`,
      daysAgo: 4 + idx * 27
    })
  })

  // 9c. Amazon Promotions (separate from Amazon Shipping in Brand mode!)
  const amazonPromos = [
    'Prime Day Early Access: Up to 45% off Home & Kitchen',
    'Flash Sale: Save 30% on Top Electronics Today',
    'Weekend Deals on Books, Games & Toys',
    'Price drop on items in your Wish List'
  ]
  amazonPromos.forEach((subject, idx) => {
    add({
      fromName: 'Amazon.com.au',
      fromEmail: 'deals@amazon.com.au',
      subject,
      snippet: 'Limited time deals just for Prime members. Free express shipping on eligible orders.',
      daysAgo: 3 + idx * 12,
      extraLabels: ['CATEGORY_PROMOTIONS']
    })
  })

  // 9d. Cross-vendor one-time security codes & login alerts (great Smart mode trash bucket!)
  add({
    fromName: 'Google',
    fromEmail: 'no-reply@accounts.google.com',
    subject: 'Security alert: New sign-in on MacBook Pro',
    snippet: 'Your Google Account was just signed in to from a new Mac device in Melbourne.',
    daysAgo: 2
  })
  add({
    fromName: 'GitHub',
    fromEmail: 'noreply@github.com',
    subject: '[GitHub] Your verification code is 492817',
    snippet: 'Enter this one-time verification code to complete your 2FA sign-in.',
    daysAgo: 5
  })
  add({
    fromName: 'Commonwealth Bank',
    fromEmail: 'netcode@commbank.com.au',
    subject: 'Your NetCode security code is ready',
    snippet: 'Use one-time passcode 883214 to verify your NetBank login. Expires in 5 minutes.',
    daysAgo: 8
  })
  add({
    fromName: 'Dropbox',
    fromEmail: 'no-reply@dropbox.com',
    subject: 'Your one-time security code: 610394',
    snippet: 'Use this verification code to confirm your login on a new browser.',
    daysAgo: 15
  })
  add({
    fromName: 'Slack',
    fromEmail: 'feedback@slack.com',
    subject: 'Slack confirmation code: 774-209',
    snippet: 'Enter this 6-digit verification code to sign in to your workspace.',
    daysAgo: 19
  })

  // 10. Individual standalone emails (realistic mixed bag)
  add({
    fromName: 'Dr. Emily Carter (Bright Smile Dental)',
    fromEmail: 'reception@brightsmile.com.au',
    subject: '6-Month Checkup Reminder for Tuesday 10:30 AM',
    snippet: 'Hi, just confirming your routine dental checkup & clean next Tuesday at 10:30 AM. Reply YES to confirm.',
    daysAgo: 1,
    isUnread: true
  })

  add({
    fromName: 'Bayside Auto Service',
    fromEmail: 'service@baysideauto.com.au',
    subject: '60,000km Logbook Service Invoice & Safety Check',
    snippet: 'Thanks for bringing your Subaru Outback in today. Please find your itemised invoice ($485.00) attached.',
    daysAgo: 14,
    hasAttachments: true,
    attachments: [
      { filename: 'Logbook_Service_Invoice_60k.pdf', mimeType: 'application/pdf', sizeBytes: 534_800 },
      { filename: 'Safety_Inspection_Photos.zip', mimeType: 'application/zip', sizeBytes: 6_740_000 }
    ]
  })

  add({
    fromName: 'Netflix',
    fromEmail: 'info@account.netflix.com',
    subject: 'Your Netflix membership price update',
    snippet: 'Starting next billing cycle, your Standard plan will update to $18.99/month. Visit Account to review options.',
    daysAgo: 21
  })

  // Multi-participant email thread (stays grouped as one Thread card & moves together)
  add({
    threadId: 'thread_demo_camping',
    fromName: 'Alex Rivera',
    fromEmail: 'alex.rivera@gmail.com',
    subject: 'Camping trip packing list for Easter long weekend',
    snippet: 'Hey everyone, kicking off the Easter camping list — I booked two powered sites at Wilsons Prom!',
    daysAgo: 5
  })

  add({
    threadId: 'thread_demo_camping',
    fromName: 'Samira Chen',
    fromEmail: 'samira.chen@gmail.com',
    subject: 'Re: Camping trip packing list for Easter long weekend',
    snippet: 'Legend! I will grab the esky, firewood, and marshmallows for the kids. Attached the campsite map.',
    daysAgo: 4,
    hasAttachments: true,
    attachments: [
      { filename: 'Wilsons_Prom_Campsite_Map.pdf', mimeType: 'application/pdf', sizeBytes: 1_840_000 }
    ]
  })

  add({
    threadId: 'thread_demo_camping',
    fromName: 'Alex Rivera',
    fromEmail: 'alex.rivera@gmail.com',
    subject: 'Re: Camping trip packing list for Easter long weekend',
    snippet: 'Awesome, I will bring the 2-burner stove and extra tarps. Can you bring the camp chairs and aeropress?',
    daysAgo: 3,
    isUnread: true
  })

  add({
    fromName: 'Spotify',
    fromEmail: 'no-reply@spotify.com',
    subject: 'Your 2026 Wrapped is here!',
    snippet: 'Take a look back at the artists, podcasts, and tracks that defined your year.',
    daysAgo: 9
  })

  return emails
}
